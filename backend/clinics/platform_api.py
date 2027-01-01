import hashlib
import secrets
from datetime import timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import pyotp
from django.conf import settings
from django.contrib.auth.hashers import check_password
from django.contrib.auth.password_validation import (
    CommonPasswordValidator,
    MinimumLengthValidator,
    NumericPasswordValidator,
    UserAttributeSimilarityValidator,
    validate_password,
)
from django.core import signing
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.db.models import Count, Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils.timezone import now
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import AuditEvent, User, UserInvitation
from accounts.tasks import ROLE_LABELS
from .mail import enqueue_email_task
from .models import Branch, Clinic, Invitation, Operator, PlatformEvent
from .tasks import send_clinic_invitation_email

SALT = "vektop.platform.session.totp" if settings.PLATFORM_REQUIRE_TOTP else "vektop.platform.session"


class PublicAccess(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"


class OperatorLogin(PublicAccess):
    @transaction.atomic
    def post(self, request):
        email = str(request.data.get("email", "")).strip().lower()
        op = Operator.objects.select_for_update().filter(email=email, active=True).first()
        stamp = now()
        step = int(stamp.timestamp()) // 30
        denied = Response({"detail": "Revisá tus datos de acceso."}, status=403)
        if op and op.locked_until and op.locked_until > stamp:
            return denied
        password_ok = check_password(str(request.data.get("password", "")), op.password if op else None)
        if op and password_ok and settings.PLATFORM_REQUIRE_TOTP:
            if not op.otp_secret:
                return Response({"detail": "Falta configurar el autenticador del operador."}, status=403)
            code = str(request.data.get("code", ""))
            if not code:
                return Response({"requires_code": True})
            password_ok = (step > op.last_step and code.isascii() and code.isdigit()
                           and len(code) == 6 and pyotp.TOTP(op.otp_secret).verify(code, for_time=stamp))
        if not (op and password_ok):
            if op:
                op.failures += 1
                if op.failures >= 5:
                    op.locked_until = stamp + timedelta(minutes=5)
                    op.failures = 0
                op.save(update_fields=["failures", "locked_until"])
            return denied
        if settings.PLATFORM_REQUIRE_TOTP:
            op.last_step = step
        op.failures = 0
        op.locked_until = None
        op.save()
        return Response({"token": signing.dumps([str(op.pk), op.updated_at.isoformat()], salt=SALT)})


class IsOperator(BasePermission):
    def has_permission(self, request, view):
        header = request.headers.get("Authorization", "")
        if not header.startswith("Platform "):
            return False
        try:
            pk, version = signing.loads(header[9:], salt=SALT, max_age=3600)
        except signing.BadSignature:
            return False
        request.operator = Operator.objects.filter(pk=pk, active=True, updated_at=version).first()
        return request.operator is not None


class ClinicData(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    timezone = serializers.CharField(max_length=64, default="America/Argentina/Buenos_Aires")
    locality = serializers.CharField(max_length=120)
    address = serializers.CharField(max_length=255)
    phone = serializers.CharField(max_length=40)
    plan = serializers.CharField(max_length=80, allow_blank=True, default="")

    def validate_timezone(self, value):
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValidationError("Zona horaria inválida.")
        return value


class Registration(ClinicData):
    defer_invitation = serializers.BooleanField(default=False)
    full_name = serializers.CharField(max_length=160)
    email = serializers.EmailField(max_length=254)

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise ValidationError("El correo ya tiene una cuenta.")
        return value.lower()


def issue(clinic, recipient):
    token = secrets.token_urlsafe(32)
    invitation, _ = Invitation.objects.update_or_create(clinic=clinic, defaults={
        "recipient": recipient, "digest": hashlib.sha256(token.encode()).hexdigest(),
        "expires": now() + timedelta(hours=48), "accepted": False,
    })
    return token, invitation


def record(clinic, actor, action, reason=""):
    PlatformEvent.objects.create(clinic=clinic, actor=actor, action=action, reason=reason)


def directory():
    return Clinic.objects.select_related("invitation__recipient").prefetch_related(
        "branch_set", Prefetch("user_set", queryset=User.objects.filter(
            role="admin", is_active=True
        ).only("clinic_id", "email", "full_name").order_by("created_at"), to_attr="admins")
    ).annotate(users=Count("user", filter=Q(user__is_active=True))).order_by("name", "id")


def describe(clinic):
    invitation = getattr(clinic, "invitation", None)
    pending = invitation and not invitation.accepted
    branch = next((b for b in clinic.branch_set.all() if b.active), None)
    admin = invitation.recipient if pending else next(iter(clinic.admins), None)
    return {
        "id": clinic.pk, "name": clinic.name, "timezone": clinic.timezone, "plan": clinic.plan,
        "locality": clinic.locality, "created": clinic.created_at, "users": clinic.users,
        "address": branch.address if branch else "", "phone": branch.phone if branch else "",
        "email": admin.email if admin else "", "full_name": admin.full_name if admin else "",
        "status": "Pendiente" if pending else "Activa" if clinic.active else "Suspendida",
        "expires": invitation.expires if pending else None,
    }


class PlatformView(APIView):
    authentication_classes = []
    permission_classes = [IsOperator]

    def finalize_response(self, *args, **kwargs):
        response = super().finalize_response(*args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class Logout(PlatformView):
    def post(self, request):
        request.operator.save(update_fields=["updated_at"])
        return Response({"closed": True})


class Directory(PlatformView):
    def get(self, request):
        return Response([describe(c) for c in directory()])

    def post(self, request):
        data = Registration(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        try:
            with transaction.atomic():
                address, phone = values.pop("address"), values.pop("phone")
                name, email = values.pop("full_name"), values.pop("email")
                deferred = values.pop("defer_invitation")
                clinic = Clinic.objects.create(active=False, **values)
                Branch.objects.create(clinic=clinic, name="Sede principal", address=address, phone=phone)
                admin = User.objects.create_user(email, full_name=name, role="admin", clinic=clinic, is_active=False)
                if deferred:
                    Invitation.objects.create(clinic=clinic, recipient=admin, digest=secrets.token_hex(32))
                    token = None
                    email_queued = False
                    record(clinic, request.operator.email, "Alta pendiente de migración")
                else:
                    token, invitation = issue(clinic, admin)
                    record(clinic, request.operator.email, "Alta e invitación")
                    email_queued = enqueue_email_task(
                        send_clinic_invitation_email, str(clinic.pk), str(invitation.pk), token
                    )
        except IntegrityError:
            raise ValidationError("No se pudo crear la clínica. Revisá si el correo ya está registrado.")
        return Response({"id": clinic.pk, "token": token, "email_queued": email_queued}, status=201)


class Detail(PlatformView):
    def get(self, request, pk):
        result = describe(get_object_or_404(directory(), pk=pk))
        result["events"] = PlatformEvent.objects.filter(clinic_id=pk).order_by("-created_at").values(
            "created_at", "actor", "action", "reason")
        return Response(result)

    @transaction.atomic
    def post(self, request, pk):
        clinic = get_object_or_404(Clinic.objects.select_for_update(), pk=pk)
        action = request.data.get("action")
        pending = Invitation.objects.filter(clinic=clinic, accepted=False).first()
        reason = ""
        result = {}
        if action == "edit":
            data = ClinicData(data=request.data)
            data.is_valid(raise_exception=True)
            values = data.validated_data
            branch = get_object_or_404(Branch, clinic=clinic, active=True)
            branch.address, branch.phone = values.pop("address"), values.pop("phone")
            branch.save()
            for field, value in values.items():
                setattr(clinic, field, value)
            clinic.save()
            label = "Datos actualizados"
        elif action == "invite" and pending:
            token, invitation = issue(clinic, pending.recipient)
            result["token"] = token
            result["email_queued"] = enqueue_email_task(
                send_clinic_invitation_email, str(clinic.pk), str(invitation.pk), token
            )
            label = "Invitación renovada" if pending.expires else "Invitación generada"
        elif action in ("suspend", "resume") and not pending and clinic.active == (action == "suspend"):
            if clinic.active:
                reason = serializers.CharField(max_length=300).run_validation(request.data.get("reason"))
            clinic.active = not clinic.active
            clinic.save()
            label = "Reactivación" if clinic.active else "Suspensión"
        else:
            raise ValidationError("Acción no disponible para el estado actual.")
        record(clinic, request.operator.email, label, reason)
        return Response(result)


class ActivatePreview(PublicAccess):
    def post(self, request):
        token = str(request.data.get("token", "")).strip()
        if not token:
            raise ValidationError("La invitación venció o ya fue utilizada.")
        digest = hashlib.sha256(token.encode()).hexdigest()
        clinic_inv = (
            Invitation.objects.select_related("clinic", "recipient")
            .filter(digest=digest, accepted=False, expires__gt=now(), clinic__active=False)
            .first()
        )
        if clinic_inv and clinic_inv.recipient.clinic_id == clinic_inv.clinic_id:
            return Response(
                {
                    "kind": "clinic",
                    "clinic_name": clinic_inv.clinic.name,
                    "full_name": clinic_inv.recipient.full_name,
                    "email": clinic_inv.recipient.email,
                    "role_label": ROLE_LABELS[User.Role.ADMIN],
                }
            )
        team_inv = (
            UserInvitation.objects.select_related("clinic", "user")
            .filter(
                digest=digest,
                accepted=False,
                expires__gt=now(),
                clinic__active=True,
                user__is_active=False,
            )
            .first()
        )
        if team_inv and team_inv.user.clinic_id == team_inv.clinic_id:
            return Response(
                {
                    "kind": "team",
                    "clinic_name": team_inv.clinic.name,
                    "full_name": team_inv.user.full_name,
                    "email": team_inv.user.email,
                    "role_label": ROLE_LABELS.get(team_inv.user.role, team_inv.user.role),
                }
            )
        raise ValidationError("La invitación venció o ya fue utilizada.")


class Activate(PublicAccess):
    @transaction.atomic
    def post(self, request):
        password = serializers.CharField(min_length=12, max_length=128, trim_whitespace=False).run_validation(
            request.data.get("password"))
        digest = hashlib.sha256(str(request.data.get("token", "")).encode()).hexdigest()
        pk = Invitation.objects.filter(digest=digest).values_list("clinic_id", flat=True).first()
        if pk:
            clinic = Clinic.objects.select_for_update().filter(pk=pk, active=False).first()
            invitation = Invitation.objects.select_for_update().filter(
                clinic=clinic, digest=digest, accepted=False, expires__gt=now()).first()
            if not invitation or invitation.recipient.clinic_id != pk:
                raise ValidationError("La invitación venció o ya fue utilizada.")
            admin = invitation.recipient
            admin.set_password(password)
            admin.is_active = True
            admin.save()
            clinic.active = True
            clinic.save()
            invitation.accepted = True
            invitation.save()
            record(clinic, admin.email, "Activación")
            return Response({"activated": True, "kind": "clinic", "clinic_name": clinic.name})

        team_pk = (
            UserInvitation.objects.filter(digest=digest).values_list("clinic_id", flat=True).first()
        )
        if team_pk:
            clinic = Clinic.objects.select_for_update().filter(pk=team_pk, active=True).first()
            team_inv = (
                UserInvitation.objects.select_for_update(of=("self",))
                .select_related("user")
                .filter(clinic=clinic, digest=digest, accepted=False, expires__gt=now())
                .first()
            )
            if not team_inv or team_inv.user.clinic_id != team_pk or team_inv.user.is_active:
                raise ValidationError("La invitación venció o ya fue utilizada.")
            user = team_inv.user
            try:
                validate_password(
                    password,
                    user,
                    password_validators=[
                        MinimumLengthValidator(12),
                        CommonPasswordValidator(),
                        NumericPasswordValidator(),
                        UserAttributeSimilarityValidator(user_attributes=("full_name", "email")),
                    ],
                )
            except DjangoValidationError as exc:
                raise ValidationError(list(exc.messages)) from exc
            user.set_password(password)
            user.is_active = True
            user.save(update_fields=["password", "is_active", "updated_at"])
            team_inv.accepted = True
            team_inv.save(update_fields=["accepted", "updated_at"])
            AuditEvent.objects.create(
                clinic=clinic,
                actor=user,
                action="accounts.user.activate",
                entity="User",
                entity_id=user.pk,
            )
            return Response({"activated": True, "kind": "team", "clinic_name": clinic.name})

        raise ValidationError("La invitación venció o ya fue utilizada.")
