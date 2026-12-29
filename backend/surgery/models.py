from django.db import models

from clinics.models import ClinicRecord


class SurgeryType(ClinicRecord):
    code = models.CharField(max_length=180)
    name = models.CharField(max_length=180)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.UniqueConstraint(fields=["clinic", "code"], name="surgerytype_code_key"),
        ]


class Surgery(ClinicRecord):
    appointment = models.OneToOneField("appointments.Appointment", on_delete=models.PROTECT)
    surgery_type = models.ForeignKey("surgery.SurgeryType", on_delete=models.PROTECT)
    status = models.CharField(
        max_length=24,
        choices=[
            ("planned", "Planificada"),
            ("in_progress", "En curso"),
            ("completed", "Finalizada"),
            ("cancelled", "Cancelado"),
        ],
        default="planned",
    )
    instructions = models.TextField(blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    confirmed_by = models.ForeignKey(
        "accounts.User", on_delete=models.PROTECT, null=True, blank=True
    )

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(status__in=["planned", "in_progress", "completed", "cancelled"]),
                name="surgery_status_valid",
            ),
        ]


class PreOp(ClinicRecord):
    surgery = models.ForeignKey("surgery.Surgery", on_delete=models.PROTECT)
    veterinarian = models.ForeignKey("accounts.Veterinarian", on_delete=models.PROTECT)
    evaluated_at = models.DateTimeField()
    result = models.CharField(
        max_length=24,
        choices=[("pending", "Pendiente"), ("fit", "Apto"), ("unfit", "No apto")],
        default="pending",
    )
    findings = models.TextField()

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(result__in=["pending", "fit", "unfit"]),
                name="preop_result_valid",
            ),
        ]


class SurgeryReport(ClinicRecord):
    surgery = models.ForeignKey("surgery.Surgery", on_delete=models.PROTECT)
    encounter = models.ForeignKey("clinical.Encounter", on_delete=models.PROTECT)
    version = models.PositiveIntegerField(default=1)
    surgeon = models.ForeignKey("accounts.Veterinarian", on_delete=models.PROTECT)
    started_at = models.DateTimeField()
    ended_at = models.DateTimeField()
    outcome = models.TextField()
    complications = models.TextField(blank=True)
    aftercare = models.TextField(blank=True)
    signed_at = models.DateTimeField()
    amendment_reason = models.TextField(blank=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(version__gte=1), name="surgeryreport_version_positive"
            ),
            models.UniqueConstraint(
                fields=["clinic", "surgery", "version"], name="surgeryreport_surgery_version_key"
            ),
            models.UniqueConstraint(
                fields=["clinic", "encounter", "version"],
                name="surgeryreport_encounter_version_key",
            ),
            models.CheckConstraint(
                condition=models.Q(ended_at__gt=models.F("started_at")),
                name="surgeryreport_dates_check",
            ),
        ]
