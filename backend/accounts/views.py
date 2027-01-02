from django.db import IntegrityError, transaction
from django.db.models.functions import Coalesce
from rest_framework.decorators import action
from rest_framework.response import Response
from .directory import issue_team_invitation
from .tasks import send_team_invitation_email
from clinics.mail import enqueue_email_task
from rest_framework import mixins, serializers, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView

from clinics.models import Clinic
from .models import AuditEvent, User, Veterinarian


class LoginView(TokenObtainPairView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"


class VeterinarianSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(read_only=True)
    access = serializers.SerializerMethodField()

    def get_access(self, vet):
        if not vet.user_id:
            return "schedule"
        return "active" if vet.user.is_active else "invited"
    specialty = serializers.CharField(max_length=120, allow_blank=True, required=False)

    class Meta:
        model = Veterinarian
        fields = ["id", "access", "full_name", "license", "jurisdiction", "specialty"]
        read_only_fields = ["id", "access", "full_name", "license", "jurisdiction"]

    def validate_specialty(self, value):
        return value.strip()


class ProfessionalInput(serializers.Serializer):
    full_name = serializers.CharField(max_length=160)
    license = serializers.CharField(max_length=64)
    jurisdiction = serializers.CharField(max_length=100)
    specialty = serializers.CharField(max_length=120, required=False, allow_blank=True)
    invite = serializers.BooleanField(default=False)
    email = serializers.EmailField(required=False)

    def validate(self, data):
        if data["invite"] and not data.get("email"):
            raise serializers.ValidationError("Indicá el correo para enviar la invitación.")
        return data


class InvitationInput(serializers.Serializer):
    email = serializers.EmailField()


class VeterinarianViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = VeterinarianSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        if not request.user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")
        if request.method in ("POST", "PATCH") and request.user.role != User.Role.ADMIN:
            raise PermissionDenied("Solo administración puede editar perfiles profesionales.")

    def get_queryset(self):
        return (
            Veterinarian.objects.for_user(self.request.user)
            .filter(Veterinarian.schedulable(), active=True)
            .select_related("user")
            .order_by(Coalesce("user__full_name", "schedule_name"), "id")
        )

    def invite_professional(self, vet, email):
        if vet.user_id:
            raise serializers.ValidationError("El profesional ya tiene una cuenta o invitación.")
        try:
            user = User.objects.create_user(
                clinic=vet.clinic, full_name=vet.full_name, email=email,
                role=User.Role.VETERINARIAN, is_active=False,
            )
        except IntegrityError as exc:
            raise serializers.ValidationError("El correo ya está en uso.") from exc
        vet.user = user
        vet.save(update_fields=["user", "updated_at"])
        actor = self.request.user
        token, invitation = issue_team_invitation(vet.clinic, user, actor)
        AuditEvent.objects.create(clinic=vet.clinic, actor=actor, action="accounts.user.invite",
                                  entity="User", entity_id=user.pk)
        queued = enqueue_email_task(send_team_invitation_email, str(vet.clinic_id), str(invitation.pk), token)
        return {**self.get_serializer(vet).data, "email": user.email,
                "invitation_token": token, "email_queued": queued}

    @transaction.atomic
    def create(self, request):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        form = ProfessionalInput(data=request.data)
        form.is_valid(raise_exception=True)
        data = dict(form.validated_data)
        invite = data.pop("invite")
        email = data.pop("email", None)
        try:
            vet = Veterinarian.objects.create(clinic=clinic, schedule_name=data.pop("full_name"), **data)
        except IntegrityError as exc:
            raise serializers.ValidationError("La matrícula ya está registrada en esa jurisdicción.") from exc
        AuditEvent.objects.create(clinic=clinic, actor=request.user, action="accounts.veterinarian.create",
                                  entity="Veterinarian", entity_id=vet.pk)
        return Response(self.invite_professional(vet, email) if invite else self.get_serializer(vet).data, status=201)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def invite(self, request, pk=None):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        vet = self.get_object()
        form = InvitationInput(data=request.data)
        form.is_valid(raise_exception=True)
        return Response(self.invite_professional(vet, form.validated_data["email"]))

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        return super().partial_update(request, *args, **kwargs)

    def perform_update(self, serializer):
        vet = serializer.save()
        AuditEvent.objects.create(
            clinic=vet.clinic,
            actor=self.request.user,
            action="accounts.veterinarian.update",
            entity="Veterinarian",
            entity_id=vet.pk,
        )
