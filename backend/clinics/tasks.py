import hashlib
import logging
from zoneinfo import ZoneInfo

from celery import shared_task
from django.conf import settings
from django.utils.timezone import now

from clinics.mail import render_email, send_transactional_email
from clinics.models import Branch, Invitation, PlatformEvent

logger = logging.getLogger(__name__)
SYSTEM_ACTOR = "sistema@vetline.app"


def build_clinic_invitation_email(
    *,
    clinic_name,
    recipient_name,
    recipient_email,
    activation_url,
    expires_local,
    locality="",
    address="",
    plan="",
):
    location = " · ".join(part for part in (address, locality) if part)
    details = [("Clínica", clinic_name)]
    if location:
        details.append(("Sede principal", location))
    if plan:
        details.append(("Plan", plan))
    details.append(("Cuenta administradora", recipient_email))
    details.append(("Vigencia del enlace", f"Hasta el {expires_local} (un solo uso)"))

    subject = f"¡Te damos la bienvenida! Activá {clinic_name} en VetLine"
    text, html = render_email(
        badge="Alta de clínica",
        greeting=f"Hola {recipient_name},",
        title=f"Activá {clinic_name} en VetLine",
        preheader=f"Tu espacio para {clinic_name} ya está listo. Creá tu contraseña y empezá a operar.",
        intro=(
            f"Ya preparamos el espacio de trabajo de {clinic_name} en VetLine. "
            "Hacé clic en el botón de abajo para elegir tu contraseña y habilitar la cuenta "
            "administradora de tu veterinaria."
        ),
        details=details,
        action_label="Activar mi clínica",
        action_url=activation_url,
        action_hint=f"Enlace personal de un solo uso · vence el {expires_local}",
        steps_title="Apenas actives tu cuenta vas a poder:",
        steps=(
            "Revisar los datos de tu sede e invitar por correo a recepción y veterinarios.",
            "Configurar consultorios, quirófanos y franjas semanales de atención.",
            "Gestionar agenda, historias clínicas y caja diaria desde el mismo lugar.",
        ),
        footer=(
            "Por seguridad, no reenvíes este enlace a terceros. Si venció o necesitás uno nuevo, "
            "pedí una renovación de invitación al equipo de VetLine."
        ),
    )
    return {
        "to": recipient_email,
        "subject": subject,
        "text": text,
        "html": html,
        "tags": ["clinic-invitation"],
    }


@shared_task(bind=True, max_retries=3)
def send_clinic_invitation_email(self, clinic_id, invitation_id, token):
    invitation = (
        Invitation.objects.select_related("clinic", "recipient")
        .filter(pk=invitation_id, clinic_id=clinic_id, accepted=False)
        .first()
    )
    if not invitation or not invitation.expires or invitation.expires <= now():
        return {"sent": False, "skipped": "inactive_or_expired"}

    digest = hashlib.sha256(str(token).encode()).hexdigest()
    if invitation.digest != digest:
        return {"sent": False, "skipped": "superseded"}

    clinic = invitation.clinic
    recipient = invitation.recipient
    branch = Branch.objects.filter(clinic=clinic, active=True).first()
    tz = ZoneInfo(clinic.timezone)
    expires_local = invitation.expires.astimezone(tz).strftime("%d/%m/%Y %H:%M")
    activation_url = f"{settings.FRONTEND_PANEL_URL}/activar#{token}"

    payload = build_clinic_invitation_email(
        clinic_name=clinic.name,
        recipient_name=recipient.full_name,
        recipient_email=recipient.email,
        activation_url=activation_url,
        expires_local=expires_local,
        locality=clinic.locality,
        address=branch.address if branch else "",
        plan=clinic.plan,
    )

    try:
        result = send_transactional_email(**payload)
    except Exception as exc:
        logger.warning(
            "Error enviando invitación de clínica %s (intento %s/%s): %s",
            clinic.pk,
            self.request.retries + 1,
            self.max_retries + 1,
            type(exc).__name__,
        )
        if self.request.retries < self.max_retries:
            countdown = 60 * (2 ** self.request.retries)
            raise self.retry(exc=exc, countdown=countdown)
        PlatformEvent.objects.create(
            clinic=clinic,
            actor=SYSTEM_ACTOR,
            action="Error al enviar invitación",
            reason=f"No se pudo enviar el correo a {recipient.email} ({type(exc).__name__}).",
        )
        return {"sent": False, "skipped": "error"}

    if result["sent"]:
        PlatformEvent.objects.create(
            clinic=clinic,
            actor=SYSTEM_ACTOR,
            action="Invitación enviada por correo",
            reason=recipient.email,
        )
    elif result["skipped"] == "blocked_recipient":
        PlatformEvent.objects.create(
            clinic=clinic,
            actor=SYSTEM_ACTOR,
            action="Invitación no enviada",
            reason=f"Dominio reservado o de demostración ({recipient.email}).",
        )
    return result
