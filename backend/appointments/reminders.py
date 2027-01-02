from datetime import timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core import signing
from django.utils.timezone import now

from appointments.models import Reminder
from clinics.mail import is_blocked_recipient, render_email

CONFIRM_SALT = "vetline.appointment.confirm"
CONFIRM_MAX_AGE_SECONDS = 60 * 60 * 24 * 90
MIN_ADVANCE_FOR_REMINDER = timedelta(hours=2)
MIN_SCHEDULE_DELAY = timedelta(minutes=5)

WEEKDAYS_ES = (
    "lunes",
    "martes",
    "miércoles",
    "jueves",
    "viernes",
    "sábado",
    "domingo",
)
MONTHS_ES = (
    "",
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
)


def format_spanish_day(local_dt):
    return (
        f"{WEEKDAYS_ES[local_dt.weekday()]} {local_dt.day} de "
        f"{MONTHS_ES[local_dt.month]} de {local_dt.year}"
    )


def make_confirmation_token(appointment):
    return signing.dumps(
        {"a": str(appointment.pk), "s": appointment.starts_at.isoformat()},
        salt=CONFIRM_SALT,
    )


def load_confirmation_token(token):
    data = signing.loads(str(token), salt=CONFIRM_SALT, max_age=CONFIRM_MAX_AGE_SECONDS)
    if not isinstance(data, dict) or "a" not in data or "s" not in data:
        raise signing.BadSignature("Invalid payload")
    return UUID(str(data["a"])), str(data["s"])


def sync_appointment_email_reminder(appointment):
    """Keeps the pending email Reminder row aligned with the appointment state and time."""
    current = now()
    pending_qs = Reminder.objects.filter(
        clinic_id=appointment.clinic_id,
        appointment=appointment,
        channel="email",
        status="pending",
    )

    owner_email = (getattr(appointment.owner, "email", "") or "").strip()
    eligible = (
        appointment.clinic.active
        and appointment.clinic.email_notifications_enabled
        and appointment.pet.active
        and appointment.pet.deceased_on is None
        and appointment.status in ("pending", "confirmed")
        and appointment.starts_at > current + MIN_ADVANCE_FOR_REMINDER
        and bool(owner_email)
        and not is_blocked_recipient(owner_email)
    )

    if not eligible:
        pending_qs.update(status="cancelled", updated_at=current)
        return None

    pending_qs.exclude(target_start=appointment.starts_at).update(
        status="cancelled", updated_at=current
    )

    lead = timedelta(hours=max(1, int(getattr(settings, "REMINDER_LEAD_HOURS", 24))))
    scheduled_at = max(current + MIN_SCHEDULE_DELAY, appointment.starts_at - lead)

    reminder, created = Reminder.objects.get_or_create(
        clinic_id=appointment.clinic_id,
        appointment=appointment,
        target_start=appointment.starts_at,
        channel="email",
        defaults={"scheduled_at": scheduled_at, "status": "pending"},
    )
    if not created and reminder.status == "cancelled":
        reminder.status = "pending"
        reminder.scheduled_at = scheduled_at
        reminder.save(update_fields=["status", "scheduled_at", "updated_at"])
    return reminder


def build_reminder_email(appointment):
    clinic = appointment.clinic
    tz = ZoneInfo(clinic.timezone)
    local_start = appointment.starts_at.astimezone(tz)
    local_end = appointment.ends_at.astimezone(tz)
    day_label = format_spanish_day(local_start)
    time_range = f"{local_start:%H:%M} a {local_end:%H:%M} h"

    branch = appointment.room.branch
    details = [
        ("Paciente", appointment.pet.name),
        ("Fecha", day_label),
        ("Horario", time_range),
        ("Profesional", appointment.veterinarian.user.full_name),
        ("Lugar", appointment.room.name),
    ]
    if branch.address:
        details.append(("Dirección", branch.address))
    if branch.phone:
        details.append(("Teléfono de la clínica", branch.phone))
    if appointment.reason:
        details.append(("Motivo", appointment.reason))

    try:
        surgery = appointment.surgery
    except type(appointment).surgery.RelatedObjectDoesNotExist:
        surgery = None
    if surgery and surgery.instructions:
        details.append(("Indicaciones preoperatorias", surgery.instructions))

    confirm_url = f"{settings.FRONTEND_PUBLIC_URL}/confirmar/{make_confirmation_token(appointment)}"
    owner_name = appointment.owner.full_name
    subject = f"Recordatorio de turno para {appointment.pet.name} — {clinic.name}"
    text, html = render_email(
        badge="Recordatorio de turno",
        greeting=f"Hola {owner_name},",
        title=f"Recordatorio de turno para {appointment.pet.name}",
        preheader=f"{appointment.pet.name} tiene turno el {day_label} a las {local_start:%H:%M} h en {clinic.name}.",
        intro=(
            f"Te recordamos el próximo turno en {clinic.name}. "
            "Podés confirmar tu asistencia o avisar si necesitás cancelar desde el botón de abajo."
        ),
        details=details,
        action_label="Confirmar o gestionar turno",
        action_url=confirm_url,
        footer=f"Enviado por {clinic.name} a través de VetLine.",
        brand="VetLine",
        brand_subtitle=clinic.name,
    )
    return {
        "to": appointment.owner.email,
        "subject": subject,
        "text": text,
        "html": html,
        "from_name": f"{clinic.name} · VetLine",
        "tags": ["appointment-reminder"],
    }
