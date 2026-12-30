from django.contrib.auth.password_validation import (
    CommonPasswordValidator,
    MinimumLengthValidator,
    NumericPasswordValidator,
    UserAttributeSimilarityValidator,
    validate_password,
)
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils.timezone import now
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from appointments.models import Appointment
from clinical.models import Encounter
from clinics.models import Clinic
from .models import AuditEvent, User, Veterinarian


class ClinicUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "full_name", "email", "role", "is_active"]


class UserInput(serializers.Serializer):
    full_name = serializers.CharField(max_length=160)
    email = serializers.EmailField(max_length=254)
    role = serializers.ChoiceField(choices=User.Role.choices)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=256)
    license = serializers.CharField(max_length=64, required=False)
    jurisdiction = serializers.CharField(max_length=100, required=False)
    specialty = serializers.CharField(max_length=120, required=False, allow_blank=True)
    is_active = serializers.BooleanField(required=False)

    def validate(self, data):
        creating = self.instance is None
        allowed = {"full_name", "email", "role"}
        if creating:
            allowed.add("password")
            if data["role"] == User.Role.VETERINARIAN:
                allowed.update({"license", "jurisdiction", "specialty"})
                if not data.get("license") or not data.get("jurisdiction"):
                    raise serializers.ValidationError("Ingresá la matrícula y su jurisdicción.")
        else:
            allowed.add("is_active")
            role = data.get("role", self.instance.role)
            if role != self.instance.role and User.Role.VETERINARIAN in (role, self.instance.role):
                raise serializers.ValidationError("El rol profesional requiere un perfil con matrícula y no se puede intercambiar.")
        if not data or set(self.initial_data) - allowed:
            raise serializers.ValidationError("Revisá los campos enviados.")
        if "email" in data:
            data["email"] = data["email"].lower()
        if creating:
            validate_password(
                data["password"], User(full_name=data["full_name"], email=data["email"]),
                password_validators=[
                    MinimumLengthValidator(12), CommonPasswordValidator(), NumericPasswordValidator(),
                    UserAttributeSimilarityValidator(user_attributes=("full_name", "email")),
                ],
            )
        return data


def check_deactivation(user):
    if user.role != User.Role.VETERINARIAN:
        return
    appointments = Appointment.objects.filter(clinic=user.clinic, veterinarian__user=user)
    if appointments.filter(
        Q(ends_at__gte=now(), status__in=["pending", "confirmed"])
        | Q(status="waiting") | Q(surgery__status__in=["planned", "in_progress"])
    ).exists() or Encounter.objects.filter(clinic=user.clinic, veterinarian__user=user, status="open").exists():
        raise serializers.ValidationError("Reasigná o cerrá los turnos, cirugías y consultas pendientes antes de desactivar la cuenta.")


class ClinicUserBase(APIView):
    def check_permissions(self, request):
        super().check_permissions(request)
        if request.user.role != User.Role.ADMIN or not request.user.clinic.active:
            raise PermissionDenied("Solo administración puede gestionar usuarios.")

    def lock_actor(self, request):
        clinic = get_object_or_404(Clinic.objects.select_for_update(), pk=request.user.clinic_id, active=True)
        actor = User.objects.filter(pk=request.user.pk, clinic=clinic, is_active=True, role=User.Role.ADMIN).first()
        if not actor:
            raise PermissionDenied()
        return actor

    def audit(self, actor, user, action):
        AuditEvent.objects.create(
            clinic=actor.clinic, actor=actor, action="accounts.user." + action, entity="User", entity_id=user.pk
        )


class ClinicUserList(ClinicUserBase):
    def get(self, request):
        users = User.objects.for_user(request.user).order_by("full_name", "id")
        return Response(ClinicUserSerializer(users, many=True).data)

    @transaction.atomic
    def post(self, request):
        actor = self.lock_actor(request)
        form = UserInput(data=request.data)
        form.is_valid(raise_exception=True)
        values = dict(form.validated_data)
        profile = {key: values.pop(key) for key in ("license", "jurisdiction", "specialty") if key in values}
        try:
            user = User.objects.create_user(clinic=actor.clinic, **values)
            if profile:
                Veterinarian.objects.create(clinic=actor.clinic, user=user, **profile)
        except IntegrityError as exc:
            raise serializers.ValidationError("El correo o la matrícula ya están en uso.") from exc
        self.audit(actor, user, "create")
        return Response(ClinicUserSerializer(user).data, status=201)


class ClinicUserDetail(ClinicUserBase):
    http_method_names = ["patch", "options"]

    @transaction.atomic
    def patch(self, request, pk):
        actor = self.lock_actor(request)
        user = get_object_or_404(User.objects.for_user(actor).select_for_update(), pk=pk)
        form = UserInput(user, data=request.data, partial=True)
        form.is_valid(raise_exception=True)
        values = form.validated_data
        if user.is_superuser or user.is_staff:
            raise PermissionDenied("Esta cuenta se administra fuera de la clínica.")
        if user.pk == actor.pk and (values.get("is_active") is False or values.get("role", user.role) != user.role):
            raise serializers.ValidationError("No podés desactivar tu cuenta ni cambiar tu propio rol.")
        action = "update"
        if "is_active" in values and values["is_active"] != user.is_active:
            action = "activate" if values["is_active"] else "deactivate"
            if not values["is_active"]:
                check_deactivation(user)
        for field, value in values.items():
            setattr(user, field, value)
        try:
            user.save(update_fields=[*values, "updated_at"])
        except IntegrityError as exc:
            raise serializers.ValidationError("El correo ya está en uso.") from exc
        self.audit(actor, user, action)
        return Response(ClinicUserSerializer(user).data)
