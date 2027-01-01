import logging

from celery import shared_task
from django.conf import settings
from django.contrib.auth.tokens import default_token_generator

from accounts.models import User
from clinics.mail import render_email, send_transactional_email

logger = logging.getLogger(__name__)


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
        title="Restablecé tu contraseña",
        intro=(
            f"Hola {user.full_name}, recibimos una solicitud para cambiar la contraseña "
            f"de tu cuenta en {user.clinic.name}."
        ),
        lines=(
            f"Cuenta: {user.email}",
            f"El enlace vence en {minutes} minutos y se puede usar una sola vez.",
        ),
        action_label="Elegir nueva contraseña",
        action_url=reset_url,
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
