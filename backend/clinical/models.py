from django.db import models

from clinics.models import ClinicRecord


class Encounter(ClinicRecord):
    appointment = models.OneToOneField(
        "appointments.Appointment", on_delete=models.PROTECT, null=True, blank=True
    )
    pet = models.ForeignKey("patients.Pet", on_delete=models.PROTECT)
    owner = models.ForeignKey("patients.Owner", on_delete=models.PROTECT)
    veterinarian = models.ForeignKey("accounts.Veterinarian", on_delete=models.PROTECT)
    room = models.ForeignKey("appointments.Room", on_delete=models.PROTECT)
    opened_at = models.DateTimeField()
    closed_at = models.DateTimeField(null=True, blank=True)
    kind = models.CharField(
        max_length=24, choices=[("consultation", "Consulta"), ("surgery", "Cirugía")]
    )
    status = models.CharField(
        max_length=24, choices=[("open", "Abierta"), ("closed", "Cerrada")], default="open"
    )

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(kind__in=["consultation", "surgery"]),
                name="encounter_kind_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=["open", "closed"]), name="encounter_status_valid"
            ),
            models.CheckConstraint(
                condition=models.Q(closed_at__gte=models.F("opened_at")),
                name="encounter_dates_check",
            ),
        ]
        indexes = [
            models.Index(fields=["clinic", "pet", "opened_at"]),
        ]


class ClinicalNote(ClinicRecord):
    encounter = models.ForeignKey("clinical.Encounter", on_delete=models.PROTECT)
    version = models.PositiveIntegerField(default=1)
    author = models.ForeignKey("accounts.Veterinarian", on_delete=models.PROTECT)
    weight_kg = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    temperature_c = models.DecimalField(max_digits=12, decimal_places=3, null=True, blank=True)
    reason = models.TextField()
    history = models.TextField(blank=True)
    general_exam = models.TextField(blank=True)
    specific_exam = models.TextField(blank=True)
    treatment = models.TextField(blank=True)
    presumptive_diagnosis = models.TextField(blank=True)
    signed_at = models.DateTimeField(null=True, blank=True)
    amendment_reason = models.TextField(blank=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(version__gte=1), name="clinicalnote_version_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(weight_kg__gt=0), name="clinicalnote_weight_kg_range"
            ),
            models.UniqueConstraint(
                fields=["clinic", "encounter", "version"], name="clinicalnote_encounter_version_key"
            ),
        ]
