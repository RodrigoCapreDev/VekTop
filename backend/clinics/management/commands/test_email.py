from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.utils.timezone import now

from accounts.models import User
from accounts.tasks import build_team_invitation_email
from clinics.mail import (
    email_delivery_enabled,
    format_sender,
    is_blocked_recipient,
    render_email,
    send_transactional_email,
)
from clinics.tasks import build_clinic_invitation_email


class Command(BaseCommand):
    help = "Envía un correo de prueba con el proveedor configurado en EMAIL_PROVIDER."

    def add_arguments(self, parser):
        parser.add_argument("recipient", help="Casilla de destino para probar la entrega.")
        parser.add_argument(
            "--kind",
            choices=["test", "clinic-invite", "team-invite", "reminder"],
            default="test",
            help="Plantilla a previsualizar: test, clinic-invite, team-invite o reminder.",
        )
        parser.add_argument(
            "--role",
            choices=[User.Role.VETERINARIAN, User.Role.RECEPTIONIST, User.Role.ADMIN],
            default=User.Role.VETERINARIAN,
            help="Rol de ejemplo al usar --kind team-invite.",
        )
        parser.add_argument(
            "--allow-reserved",
            action="store_true",
            help="Permite dominios reservados (solo útil con EMAIL_PROVIDER=console).",
        )

    def handle(self, recipient, kind="test", role=User.Role.VETERINARIAN, allow_reserved=False, **options):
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

        panel_url = settings.FRONTEND_PANEL_URL
        public_url = settings.FRONTEND_PUBLIC_URL

        if kind == "clinic-invite":
            expires = (now() + timedelta(hours=48)).strftime("%d/%m/%Y %H:%M")
            payload = build_clinic_invitation_email(
                clinic_name="Veterinaria San Roque",
                recipient_name="Dra. Lucía Fernández",
                recipient_email=recipient,
                activation_url=f"{panel_url}/activar#demo-alta-clinica",
                expires_local=expires,
                locality="Rosario",
                address="Av. Pellegrini 1420",
                plan="Profesional",
            )
            payload["tags"] = ["test", "clinic-invitation"]
        elif kind == "team-invite":
            expires = (now() + timedelta(hours=72)).strftime("%d/%m/%Y %H:%M")
            payload = build_team_invitation_email(
                clinic_name="Veterinaria San Roque",
                user_name="Dr. Martín Díaz",
                user_email=recipient,
                role=role,
                inviter_name="Lucía Fernández",
                activation_url=f"{panel_url}/activar#demo-equipo",
                expires_local=expires,
                branch_address="Av. Pellegrini 1420",
                specialty="Clínica médica" if role == User.Role.VETERINARIAN else "",
                license_number="MP-4821" if role == User.Role.VETERINARIAN else "",
            )
            payload["tags"] = ["test", "team-invitation"]
        elif kind == "reminder":
            text, html = render_email(
                badge="Recordatorio de turno",
                greeting="Hola Carla Méndez,",
                title="Recordatorio de turno para Toby",
                preheader="Toby tiene turno mañana a las 10:30 h en Veterinaria San Roque.",
                intro=(
                    "Te recordamos el próximo turno en Veterinaria San Roque. "
                    "Podés confirmar tu asistencia o avisar si necesitás cancelar desde el botón de abajo."
                ),
                details=(
                    ("Paciente", "Toby"),
                    ("Fecha", "mañana"),
                    ("Horario", "10:30 a 11:00 h"),
                    ("Profesional", "Dr. Martín Díaz"),
                    ("Lugar", "Consultorio 1"),
                    ("Dirección", "Av. Pellegrini 1420"),
                    ("Motivo", "Control anual y vacunación"),
                ),
                action_label="Confirmar o gestionar turno",
                action_url=f"{public_url}/confirmar/demo-turno",
                footer="Enviado por Veterinaria San Roque a través de VetLine.",
                brand="VetLine",
                brand_subtitle="Veterinaria San Roque",
            )
            payload = {
                "to": recipient,
                "subject": "Recordatorio de turno para Toby — Veterinaria San Roque",
                "text": text,
                "html": html,
                "from_name": "Veterinaria San Roque · VetLine",
                "tags": ["test", "appointment-reminder"],
            }
        else:
            text, html = render_email(
                badge="Prueba técnica",
                title="Prueba de correo transaccional",
                preheader="Verificación de entrega desde VetLine.",
                intro=(
                    "Si recibiste este mensaje, la configuración de envío de VetLine "
                    "está funcionando correctamente."
                ),
                details=(
                    ("Proveedor activo", provider),
                    ("Remitente", format_sender()),
                    ("Panel configurado", panel_url),
                ),
                footer="Mensaje técnico enviado con manage.py test_email.",
            )
            payload = {
                "to": recipient,
                "subject": "Prueba de correo · VetLine",
                "text": text,
                "html": html,
                "tags": ["test"],
            }

        result = send_transactional_email(**payload, allow_reserved=allow_reserved)
        ref = result["provider_ref"] or "sin referencia (backend local)"
        self.stdout.write(
            self.style.SUCCESS(
                f"Correo ({kind}) enviado a {recipient} vía {provider} · "
                f"From: {format_sender(payload.get('from_name'))} · ID: {ref}"
            )
        )
