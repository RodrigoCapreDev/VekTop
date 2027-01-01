import hashlib
import logging
from zoneinfo import ZoneInfo

from celery import shared_task
from django.conf import settings
from django.utils.timezone import now

from clinics.mail import render_email, send_transactional_email
from clinics.models import Invitation, PlatformEvent

logger = logging.getLogger(__name__)
SYSTEM_ACTOR = "sistema@vetline.app"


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
    tz = ZoneInfo(clinic.timezone)
    expires_local = invitation.expires.astimezone(tz).strftime("%d/%m/%Y %H:%M")
    activation_url = f"{settings.FRONTEND_PANEL_URL}/activar#{token}"

    text, html = render_email(
        title=f"Activá {clinic.name} en VetLine",
        intro=(
            f"Hola {recipient.full_name}, ya está lista la cuenta de {clinic.name} en VetLine. "
            "Usá el siguiente enlace para elegir tu contraseña y activar el acceso."
        ),
        lines=(
            f"Clínica: {clinic.name}",
            f"Usuario administrador: {recipient.email}",
            f"Enlace válido hasta el {expires_local} (un solo uso)",
        ),
        action_label="Activar cuenta",
        action_url=activation_url,
        footer=(
            "Si el enlace venció, pedí una nueva invitación a administración de VetLine. "
            "No reenvíes este correo a terceros."
        ),
    )

    try:
        result = send_transactional_email(
            to=recipient.email,
            subject=f"Activá {clinic.name} en VetLine",
            text=text,
            html=html,
            tags=["clinic-invitation"],
        )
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
