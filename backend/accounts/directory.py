import hashlib
import secrets
from datetime import timedelta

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

from accounts.tasks import send_team_invitation_email
from appointments.models import Appointment
from clinical.models import Encounter
from clinics.mail import enqueue_email_task
from clinics.models import Clinic
from .models import AuditEvent, User, UserInvitation, Veterinarian

TEAM_INVITATION_HOURS = 72


def issue_team_invitation(clinic, user, invited_by):
    token = secrets.token_urlsafe(32)
    invitation, _ = UserInvitation.objects.update_or_create(
        user=user,
        defaults={
            "clinic": clinic,
            "invited_by": invited_by,
            "digest": hashlib.sha256(token.encode()).hexdigest(),
            "expires": now() + timedelta(hours=TEAM_INVITATION_HOURS),
            "accepted": False,
        },
    )
    return token, invitation


class ClinicUserSerializer(serializers.ModelSerializer):
    invitation_status = serializers.SerializerMethodField()
    invitation_expires = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "full_name",
            "email",
            "role",
            "is_active",
            "invitation_status",
            "invitation_expires",
        ]

    def _pending_invitation(self, obj):
        if obj.is_active:
            return None
        try:
            invitation = obj.userinvitation
        except User.userinvitation.RelatedObjectDoesNotExist:
            return None
        return None if invitation.accepted else invitation

    def get_invitation_status(self, obj):
        invitation = self._pending_invitation(obj)
        if not invitation:
            return None
        return "pending" if invitation.expires > now() else "expired"

    def get_invitation_expires(self, obj):
        invitation = self._pending_invitation(obj)
        return invitation.expires if invitation else None


class UserInput(serializers.Serializer):
    full_name = serializers.CharField(max_length=160)
    email = serializers.EmailField(max_length=254)
    role = serializers.ChoiceField(choices=User.Role.choices)
    invite = serializers.BooleanField(required=False, default=False)
    password = serializers.CharField(
        write_only=True, trim_whitespace=False, max_length=256, required=False, allow_blank=False
    )
    license = serializers.CharField(max_length=64, required=False)
    jurisdiction = serializers.CharField(max_length=100, required=False)
    specialty = serializers.CharField(max_length=120, required=False, allow_blank=True)
    is_active = serializers.BooleanField(required=False)

    def validate(self, data):
        creating = self.instance is None
        inviting = bool(creating and data.get("invite"))
        allowed = {"full_name", "email", "role"}
        if creating:
            allowed.add("invite")
            if not inviting:
                allowed.add("password")
            if data["role"] == User.Role.VETERINARIAN:
                allowed.update({"license", "jurisdiction", "specialty"})
                if not data.get("license") or not data.get("jurisdiction"):
                    raise serializers.ValidationError("Ingresá la matrícula y su jurisdicción.")
        else:
            allowed.add("is_active")
            role = data.get("role", self.instance.role)
            if role != self.instance.role and User.Role.VETERINARIAN in (role, self.instance.role):
                raise serializers.ValidationError(
                    "El rol profesional requiere un perfil con matrícula y no se puede intercambiar."
                )
        if not data or set(self.initial_data) - allowed:
            raise serializers.ValidationError("Revisá los campos enviados.")
        if "email" in data:
            data["email"] = data["email"].lower()
        if creating and not inviting:
            if not data.get("password"):
                raise serializers.ValidationError("Ingresá una contraseña o enviá una invitación por correo.")
            validate_password(
                data["password"],
                User(full_name=data["full_name"], email=data["email"]),
                password_validators=[
                    MinimumLengthValidator(12),
                    CommonPasswordValidator(),
                    NumericPasswordValidator(),
                    UserAttributeSimilarityValidator(user_attributes=("full_name", "email")),
                ],
            )
        return data


def check_deactivation(user):
    if user.role != User.Role.VETERINARIAN:
        return
    appointments = Appointment.objects.filter(clinic=user.clinic, veterinarian__user=user)
    if (
        appointments.filter(
            Q(ends_at__gte=now(), status__in=["pending", "confirmed"])
            | Q(status="waiting")
            | Q(surgery__status__in=["planned", "in_progress"])
        ).exists()
        or Encounter.objects.filter(clinic=user.clinic, veterinarian__user=user, status="open").exists()
    ):
        raise serializers.ValidationError(
            "Reasigná o cerrá los turnos, cirugías y consultas pendientes antes de desactivar la cuenta."
        )


class ClinicUserBase(APIView):
    def check_permissions(self, request):
        super().check_permissions(request)
        if request.user.role != User.Role.ADMIN or not request.user.clinic.active:
            raise PermissionDenied("Solo administración puede gestionar usuarios.")

    def lock_actor(self, request):
        clinic = get_object_or_404(
            Clinic.objects.select_for_update(), pk=request.user.clinic_id, active=True
        )
        actor = User.objects.filter(
            pk=request.user.pk, clinic=clinic, is_active=True, role=User.Role.ADMIN
        ).first()
        if not actor:
            raise PermissionDenied()
        return actor

    def audit(self, actor, user, action):
        AuditEvent.objects.create(
            clinic=actor.clinic,
            actor=actor,
            action="accounts.user." + action,
            entity="User",
            entity_id=user.pk,
        )


class ClinicUserList(ClinicUserBase):
    def get(self, request):
        users = (
            User.objects.for_user(request.user)
            .select_related("userinvitation")
            .order_by("full_name", "id")
        )
        return Response(ClinicUserSerializer(users, many=True).data)

    @transaction.atomic
    def post(self, request):
        actor = self.lock_actor(request)
        form = UserInput(data=request.data)
        form.is_valid(raise_exception=True)
        values = dict(form.validated_data)
        inviting = bool(values.pop("invite", False))
        profile = {key: values.pop(key) for key in ("license", "jurisdiction", "specialty") if key in values}
        try:
            if inviting:
                values.pop("password", None)
                user = User.objects.create_user(clinic=actor.clinic, is_active=False, **values)
                user.set_unusable_password()
                user.save(update_fields=["password"])
            else:
                user = User.objects.create_user(clinic=actor.clinic, **values)
            if profile:
                Veterinarian.objects.create(clinic=actor.clinic, user=user, **profile)
        except IntegrityError as exc:
            raise serializers.ValidationError("El correo o la matrícula ya están en uso.") from exc

        if inviting:
            token, invitation = issue_team_invitation(actor.clinic, user, actor)
            self.audit(actor, user, "invite")
            email_queued = enqueue_email_task(
                send_team_invitation_email, str(actor.clinic_id), str(invitation.pk), token
            )
            user = User.objects.select_related("userinvitation").get(pk=user.pk)
            return Response(
                {
                    **ClinicUserSerializer(user).data,
                    "invitation_token": token,
                    "email_queued": email_queued,
                },
                status=201,
            )

        self.audit(actor, user, "create")
        user = User.objects.select_related("userinvitation").get(pk=user.pk)
        return Response(ClinicUserSerializer(user).data, status=201)


class ClinicUserDetail(ClinicUserBase):
    http_method_names = ["patch", "options"]

    @transaction.atomic
    def patch(self, request, pk):
        actor = self.lock_actor(request)
        user = get_object_or_404(
            User.objects.for_user(actor).select_for_update(of=("self",)).select_related("userinvitation"),
            pk=pk,
        )
        form = UserInput(user, data=request.data, partial=True)
        form.is_valid(raise_exception=True)
        values = dict(form.validated_data)
        values.pop("invite", None)
        if user.is_superuser or user.is_staff:
            raise PermissionDenied("Esta cuenta se administra fuera de la clínica.")
        if user.pk == actor.pk and (
            values.get("is_active") is False or values.get("role", user.role) != user.role
        ):
            raise serializers.ValidationError("No podés desactivar tu cuenta ni cambiar tu propio rol.")
        action = "update"
        if "is_active" in values and values["is_active"] != user.is_active:
            if values["is_active"] and not user.has_usable_password():
                raise serializers.ValidationError(
                    "Esta cuenta todavía no aceptó su invitación. Reenviale el enlace para que elija su contraseña."
                )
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


class ClinicUserInvite(ClinicUserBase):
    http_method_names = ["post", "options"]

    @transaction.atomic
    def post(self, request, pk):
        actor = self.lock_actor(request)
        user = get_object_or_404(
            User.objects.for_user(actor).select_for_update(of=("self",)).select_related("userinvitation"),
            pk=pk,
        )
        if user.is_active:
            raise serializers.ValidationError("Esta cuenta ya está activa.")
        try:
            pending = user.userinvitation
        except User.userinvitation.RelatedObjectDoesNotExist:
            pending = None
        if not pending or pending.accepted:
            raise serializers.ValidationError("Esta cuenta no tiene una invitación pendiente.")

        token, invitation = issue_team_invitation(actor.clinic, user, actor)
        self.audit(actor, user, "reinvite")
        email_queued = enqueue_email_task(
            send_team_invitation_email, str(actor.clinic_id), str(invitation.pk), token
        )
        user = User.objects.select_related("userinvitation").get(pk=user.pk)
        return Response(
            {
                **ClinicUserSerializer(user).data,
                "invitation_token": token,
                "email_queued": email_queued,
            }
        )
