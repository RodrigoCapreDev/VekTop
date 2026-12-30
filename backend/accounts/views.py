from django.db import transaction
from rest_framework import mixins, serializers, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import ListAPIView
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView

from clinics.models import Clinic
from .models import AuditEvent, User, Veterinarian


class LoginView(TokenObtainPairView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"


class ClinicUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "full_name", "email", "role", "is_active"]


class ClinicUserList(ListAPIView):
    serializer_class = ClinicUserSerializer

    def get_queryset(self):
        user = self.request.user
        if user.role != User.Role.ADMIN or not user.clinic.active:
            raise PermissionDenied("Solo administración puede consultar los usuarios.")
        return User.objects.for_user(user).order_by("full_name", "id")


class VeterinarianSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    specialty = serializers.CharField(max_length=120, allow_blank=True, required=False)

    class Meta:
        model = Veterinarian
        fields = ["id", "full_name", "license", "jurisdiction", "specialty"]
        read_only_fields = ["id", "full_name", "license", "jurisdiction"]

    def validate_specialty(self, value):
        return value.strip()


class VeterinarianViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = VeterinarianSerializer
    http_method_names = ["get", "patch", "head", "options"]
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        if not request.user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")
        if request.method == "PATCH" and request.user.role != User.Role.ADMIN:
            raise PermissionDenied("Solo administración puede editar perfiles profesionales.")

    def get_queryset(self):
        return (
            Veterinarian.objects.for_user(self.request.user)
            .filter(active=True, user__is_active=True)
            .select_related("user")
            .order_by("user__full_name", "id")
        )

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
