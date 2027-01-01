import hashlib
import logging
from zoneinfo import ZoneInfo

from celery import shared_task
from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.utils.timezone import now

from accounts.models import AuditEvent, User, UserInvitation
from clinics.mail import render_email, send_transactional_email
from clinics.models import Branch

logger = logging.getLogger(__name__)

ROLE_LABELS = {
    User.Role.ADMIN: "Administración",
    User.Role.RECEPTIONIST: "Recepción",
    User.Role.VETERINARIAN: "Profesional",
}

ROLE_STEPS = {
    User.Role.VETERINARIAN: (
        "Revisar tu agenda diaria, sobreturnos y pacientes esperando en sala.",
        "Registrar evoluciones clínicas, vacunas, pesos y comandas desde consulta.",
        "Acceder al historial completo de cada paciente y al cronograma de quirófano.",
    ),
    User.Role.RECEPTIONIST: (
        "Agendar y confirmar turnos en Agenda y seguir la sala de espera en vivo.",
        "Dar de alta clientes, pacientes y programar cirugías en Quirófano.",
        "Operar la caja diaria, facturar comandas y registrar ventas de mostrador.",
    ),
    User.Role.ADMIN: (
        "Supervisar Agenda, Consultas, Quirófano, Caja y Catálogo de la clínica.",
        "Gestionar profesionales, consultorios, franjas horarias y cuentas del equipo.",
        "Configurar los datos de la sede y las notificaciones automáticas.",
    ),
}


def build_team_invitation_email(
    *,
    clinic_name,
    user_name,
    user_email,
    role,
    inviter_name,
    activation_url,
    expires_local,
    branch_address="",
    specialty="",
    license_number="",
):
    role_label = ROLE_LABELS.get(role, role)
    role_detail = role_label
    if role == User.Role.VETERINARIAN:
        extras = [part for part in (specialty, f"Mat. {license_number}" if license_number else "") if part]
        if extras:
            role_detail = f"{role_label} · {' · '.join(extras)}"

    details = [
        ("Clínica", clinic_name),
        ("Rol asignado", role_detail),
        ("Te invitó", inviter_name),
        ("Tu correo de acceso", user_email),
        ("Vigencia del enlace", f"Hasta el {expires_local} (un solo uso)"),
    ]
    if branch_address:
        details.insert(1, ("Sede", branch_address))

    subject = f"{inviter_name} te invitó al equipo de {clinic_name} en VetLine"
    text, html = render_email(
        badge="Invitación al equipo",
        greeting=f"Hola {user_name},",
        title=f"Sumate al equipo de {clinic_name}",
        preheader=f"{inviter_name} te invitó a ingresar a {clinic_name} en VetLine como {role_label}.",
        intro=(
            f"{inviter_name} te invitó a formar parte del equipo de {clinic_name} en VetLine "
            f"con el rol de {role_label}. Solo falta que elijas tu contraseña para empezar a usar la plataforma."
        ),
        details=details,
        action_label="Aceptar invitación y crear contraseña",
        action_url=activation_url,
        action_hint=f"Enlace personal de un solo uso · vence el {expires_local}",
        steps_title="Desde tu cuenta vas a poder:",
        steps=ROLE_STEPS.get(role, ROLE_STEPS[User.Role.RECEPTIONIST]),
        footer=(
            f"Si no esperabas esta invitación, podés ignorar este correo o consultar con {clinic_name}. "
            "No compartas este enlace con otras personas."
        ),
        brand="VetLine",
        brand_subtitle=clinic_name,
    )
    return {
        "to": user_email,
        "subject": subject,
        "text": text,
        "html": html,
        "from_name": f"{clinic_name} · VetLine",
        "tags": ["team-invitation"],
    }


@shared_task(bind=True, max_retries=3)
def send_team_invitation_email(self, clinic_id, invitation_id, token):
    invitation = (
        UserInvitation.objects.select_related(
            "clinic",
            "user",
            "invited_by",
            "user__veterinarian",
        )
        .filter(pk=invitation_id, clinic_id=clinic_id, accepted=False, clinic__active=True)
        .first()
    )
    if not invitation or invitation.expires <= now() or invitation.user.is_active:
        return {"sent": False, "skipped": "inactive_or_expired"}

    digest = hashlib.sha256(str(token).encode()).hexdigest()
    if invitation.digest != digest:
        return {"sent": False, "skipped": "superseded"}

    clinic = invitation.clinic
    user = invitation.user
    branch = Branch.objects.filter(clinic=clinic, active=True).first()
    tz = ZoneInfo(clinic.timezone)
    expires_local = invitation.expires.astimezone(tz).strftime("%d/%m/%Y %H:%M")
    activation_url = f"{settings.FRONTEND_PANEL_URL}/activar#{token}"

    try:
        vet = user.veterinarian
    except User.veterinarian.RelatedObjectDoesNotExist:
        vet = None

    payload = build_team_invitation_email(
        clinic_name=clinic.name,
        user_name=user.full_name,
        user_email=user.email,
        role=user.role,
        inviter_name=invitation.invited_by.full_name,
        activation_url=activation_url,
        expires_local=expires_local,
        branch_address=branch.address if branch else "",
        specialty=vet.specialty if vet else "",
        license_number=vet.license if vet else "",
    )

    try:
        result = send_transactional_email(**payload)
    except Exception as exc:
        logger.warning(
            "Error enviando invitación de equipo para usuario %s (intento %s/%s): %s",
            user.pk,
            self.request.retries + 1,
            self.max_retries + 1,
            type(exc).__name__,
        )
        if self.request.retries < self.max_retries:
            countdown = 60 * (2 ** self.request.retries)
            raise self.retry(exc=exc, countdown=countdown)
        AuditEvent.objects.create(
            clinic=clinic,
            actor=invitation.invited_by,
            action="accounts.user.invite_failed",
            entity="User",
            entity_id=user.pk,
            reason=type(exc).__name__,
        )
        return {"sent": False, "skipped": "error"}

    if result["sent"]:
        AuditEvent.objects.create(
            clinic=clinic,
            actor=invitation.invited_by,
            action="accounts.user.invite_sent",
            entity="User",
            entity_id=user.pk,
        )
    return result


@shared_task(bind=True, max_retries=3)
def send_password_reset_email(self, user_id, uid, token):
    user = (
        User.objects.select_related("clinic")
        .filter(pk=user_id, is_active=True, clinic__active=True)
        .first()
    )
    if not user or not default_token_generator.check_token(user, token):
        return {"sent": False, "skipped": "inactive_or_invalid"}

    minutes = max(1, int(getattr(settings, "PASSWORD_RESET_TIMEOUT", 3600)) // 60)
    reset_url = f"{settings.FRONTEND_PANEL_URL}/recuperar#{uid}.{token}"

    text, html = render_email(
        badge="Seguridad",
        greeting=f"Hola {user.full_name},",
        title="Restablecé tu contraseña",
        preheader=f"Recibimos una solicitud para cambiar tu contraseña de {user.clinic.name} en VetLine.",
        intro=(
            f"Recibimos una solicitud para cambiar la contraseña de tu cuenta en {user.clinic.name}. "
            "Hacé clic en el botón de abajo para definir una nueva clave."
        ),
        details=(
            ("Clínica", user.clinic.name),
            ("Cuenta", user.email),
            ("Vigencia del enlace", f"{minutes} minutos (un solo uso)"),
        ),
        action_label="Elegir nueva contraseña",
        action_url=reset_url,
        action_hint=f"El enlace vence en {minutes} minutos y se invalida al usarlo.",
        footer="Si no pediste este cambio, podés ignorar este correo. Tu contraseña actual sigue vigente.",
    )

    try:
        return send_transactional_email(
            to=user.email,
            subject="Restablecé tu contraseña · VetLine",
            text=text,
            html=html,
            tags=["password-reset"],
        )
    except Exception as exc:
        logger.warning(
            "Error enviando recupero de contraseña para usuario %s (intento %s/%s): %s",
            user.pk,
            self.request.retries + 1,
            self.max_retries + 1,
            type(exc).__name__,
        )
        if self.request.retries < self.max_retries:
            countdown = 60 * (2 ** self.request.retries)
            raise self.retry(exc=exc, countdown=countdown)
        return {"sent": False, "skipped": "error"}
