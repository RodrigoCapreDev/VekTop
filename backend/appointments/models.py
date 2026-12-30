from django.db import models

from clinics.models import ClinicRecord


class Room(ClinicRecord):
    branch = models.ForeignKey("clinics.Branch", on_delete=models.PROTECT)
    name = models.CharField(max_length=180)
    kind = models.CharField(
        max_length=24,
        choices=[
            ("consultation", "Consulta"),
            ("surgery", "Cirugía"),
            ("diagnostic", "Diagnóstico"),
        ],
    )
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(kind__in=["consultation", "surgery", "diagnostic"]),
                name="room_kind_valid",
            ),
            models.UniqueConstraint(
                fields=["clinic", "branch", "name"], name="room_branch_name_key"
            ),
        ]


class Shift(ClinicRecord):
    veterinarian = models.ForeignKey("accounts.Veterinarian", on_delete=models.PROTECT)
    room = models.ForeignKey("appointments.Room", on_delete=models.PROTECT)
    weekday = models.PositiveIntegerField()
    start_local = models.TimeField()
    end_local = models.TimeField()
    slot_minutes = models.PositiveIntegerField(default=30)
    valid_from = models.DateField()
    valid_to = models.DateField(null=True, blank=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(weekday__range=(1, 7)), name="shift_dates_check"
            ),
            models.CheckConstraint(
                condition=models.Q(slot_minutes__gt=0), name="shift_scope_check"
            ),
            models.CheckConstraint(
                condition=models.Q(end_local__gt=models.F("start_local")), name="shift_hours_check"
            ),
            models.CheckConstraint(
                condition=models.Q(valid_to__gte=models.F("valid_from")),
                name="shift_validity_check",
            ),
        ]


class Block(ClinicRecord):
    veterinarian = models.ForeignKey(
        "accounts.Veterinarian", on_delete=models.PROTECT, null=True, blank=True
    )
    room = models.ForeignKey("appointments.Room", on_delete=models.PROTECT, null=True, blank=True)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    reason = models.CharField(max_length=180)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(ends_at__gt=models.F("starts_at")), name="block_dates_check"
            ),
            models.CheckConstraint(
                condition=models.Q(room__isnull=False) | models.Q(veterinarian__isnull=False),
                name="block_scope_check",
            ),
        ]


class Appointment(ClinicRecord):
    pet = models.ForeignKey("patients.Pet", on_delete=models.PROTECT)
    owner = models.ForeignKey("patients.Owner", on_delete=models.PROTECT)
    veterinarian = models.ForeignKey("accounts.Veterinarian", on_delete=models.PROTECT)
    room = models.ForeignKey("appointments.Room", on_delete=models.PROTECT)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    status = models.CharField(
        max_length=24,
        choices=[
            ("pending", "Pendiente"),
            ("confirmed", "Confirmado"),
            ("waiting", "En espera"),
            ("attended", "Atendido"),
            ("cancelled", "Cancelado"),
        ],
        default="pending",
    )
    reason = models.TextField(blank=True)
    internal_notes = models.TextField(blank=True)
    is_overbooking = models.BooleanField(default=False)
    waiting_since = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(
                    status__in=["pending", "confirmed", "waiting", "attended", "cancelled"]
                ),
                name="appointment_status_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(ends_at__gt=models.F("starts_at")),
                name="appointment_dates_check",
            ),
        ]
        indexes = [
            models.Index(fields=["clinic", "veterinarian", "starts_at"]),
            models.Index(fields=["clinic", "room", "starts_at"]),
            models.Index(fields=["clinic", "pet", "starts_at"]),
        ]


class Reminder(ClinicRecord):
    appointment = models.ForeignKey("appointments.Appointment", on_delete=models.PROTECT)
    channel = models.CharField(
        max_length=24, choices=[("email", "Correo"), ("whatsapp", "WhatsApp")]
    )
    scheduled_at = models.DateTimeField()
    target_start = models.DateTimeField()
    sent_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=24,
        choices=[
            ("pending", "Pendiente"),
            ("sent", "Enviado"),
            ("failed", "Fallido"),
            ("cancelled", "Cancelado"),
        ],
        default="pending",
    )
    attempts = models.PositiveIntegerField(default=0)
    provider_ref = models.CharField(max_length=180, blank=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(channel__in=["email", "whatsapp"]), name="reminder_channel_valid"
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=["pending", "sent", "failed", "cancelled"]),
                name="reminder_status_valid",
            ),
            models.UniqueConstraint(
                fields=["clinic", "appointment", "target_start", "channel"],
                name="reminder_appointment_target_start_channel_key",
            ),
        ]
        indexes = [
            models.Index(fields=["clinic", "status", "scheduled_at"]),
        ]
