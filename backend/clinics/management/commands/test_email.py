from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email

from clinics.mail import (
    email_delivery_enabled,
    format_sender,
    is_blocked_recipient,
    render_email,
    send_transactional_email,
)


class Command(BaseCommand):
    help = "Envía un correo de prueba con el proveedor configurado en EMAIL_PROVIDER."

    def add_arguments(self, parser):
        parser.add_argument("recipient", help="Casilla de destino para probar la entrega.")
        parser.add_argument(
            "--allow-reserved",
            action="store_true",
            help="Permite dominios reservados (solo útil con EMAIL_PROVIDER=console).",
        )

    def handle(self, recipient, allow_reserved=False, **options):
        recipient = recipient.strip().lower()
        try:
            validate_email(recipient)
        except ValidationError as exc:
            raise CommandError("Ingresá una dirección de correo válida.") from exc

        if not email_delivery_enabled():
            raise CommandError(
                "El correo está desactivado (EMAIL_PROVIDER=dummy). "
                "Configurá EMAIL_PROVIDER=resend, ses o console antes de probar."
            )

        provider = getattr(settings, "EMAIL_PROVIDER", "custom")
        if not allow_reserved and is_blocked_recipient(recipient):
            raise CommandError(
                f"Se bloqueó el envío a {recipient} por ser un dominio reservado o de demostración."
            )

        text, html = render_email(
            title="Prueba de correo transaccional",
            intro=(
                "Si recibiste este mensaje, la configuración de envío de VetLine "
                "está funcionando correctamente."
            ),
            lines=(
                f"Proveedor activo: {provider}",
                f"Remitente: {format_sender()}",
                f"Panel configurado: {settings.FRONTEND_PANEL_URL}",
            ),
            footer="Mensaje técnico enviado con manage.py test_email.",
        )

        result = send_transactional_email(
            to=recipient,
            subject="Prueba de correo · VetLine",
            text=text,
            html=html,
            tags=["test"],
            allow_reserved=allow_reserved,
        )
        ref = result["provider_ref"] or "sin referencia (backend local)"
        self.stdout.write(
            self.style.SUCCESS(
                f"Correo enviado a {recipient} vía {provider} · From: {format_sender()} · ID: {ref}"
            )
        )
