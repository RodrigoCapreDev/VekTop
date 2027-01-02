import logging
from datetime import timedelta

from celery import shared_task
from django.db import transaction
from django.utils.timezone import now

from appointments.models import Reminder
from appointments.reminders import build_reminder_email
from clinics.mail import email_delivery_enabled, is_blocked_recipient, send_transactional_email

logger = logging.getLogger(__name__)
MAX_REMINDER_ATTEMPTS = 3


def _process_one_reminder(reminder_id):
    with transaction.atomic():
        reminder = (
            Reminder.objects.select_for_update(skip_locked=True, of=("self",))
            .select_related(
                "clinic",
                "appointment__owner",
                "appointment__pet",
                "appointment__veterinarian__user",
                "appointment__room__branch",
                "appointment__surgery",
            )
            .filter(pk=reminder_id, channel="email", status="pending")
            .first()
        )
        if not reminder:
            return "skipped"

        current = now()
        appt = reminder.appointment
        owner_email = (appt.owner.email or "").strip()
        still_valid = (
            reminder.clinic.active
            and reminder.clinic.email_notifications_enabled
            and appt.pet.active
            and appt.pet.deceased_on is None
            and appt.status in ("pending", "confirmed")
            and appt.starts_at > current
            and appt.starts_at == reminder.target_start
            and bool(owner_email)
            and not is_blocked_recipient(owner_email)
        )
        if not still_valid:
            reminder.status = "cancelled"
            reminder.save(update_fields=["status", "updated_at"])
            return "cancelled"

        payload = build_reminder_email(appt)
        try:
            result = send_transactional_email(**payload)
        except Exception as exc:
            reminder.attempts += 1
            logger.warning(
                "Error enviando recordatorio %s (intento %s/%s): %s",
                reminder.pk,
                reminder.attempts,
                MAX_REMINDER_ATTEMPTS,
                type(exc).__name__,
            )
            if reminder.attempts >= MAX_REMINDER_ATTEMPTS:
                reminder.status = "failed"
                reminder.save(update_fields=["attempts", "status", "updated_at"])
                return "failed"
            reminder.scheduled_at = current + timedelta(minutes=15 * reminder.attempts)
            reminder.save(update_fields=["attempts", "scheduled_at", "updated_at"])
            return "retry"

        if result["sent"]:
            reminder.status = "sent"
            reminder.sent_at = current
            reminder.attempts += 1
            reminder.provider_ref = result["provider_ref"][:180]
            reminder.save(
                update_fields=["status", "sent_at", "attempts", "provider_ref", "updated_at"]
            )
            return "sent"

        reminder.status = "cancelled"
        reminder.save(update_fields=["status", "updated_at"])
        return "cancelled"


@shared_task
def dispatch_due_reminders(limit=50):
    if not email_delivery_enabled():
        return {"sent": 0, "cancelled": 0, "failed": 0, "retry": 0, "skipped": "disabled"}

    due_ids = list(
        Reminder.objects.filter(
            channel="email",
            status="pending",
            scheduled_at__lte=now(),
        )
        .order_by("scheduled_at", "id")
        .values_list("pk", flat=True)[:limit]
    )

    counts = {"sent": 0, "cancelled": 0, "failed": 0, "retry": 0}
    for reminder_id in due_ids:
        outcome = _process_one_reminder(reminder_id)
        if outcome in counts:
            counts[outcome] += 1
    return counts
