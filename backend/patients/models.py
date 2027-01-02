from django.db import models

from clinics.models import ClinicRecord


class Owner(ClinicRecord):
    full_name = models.CharField(max_length=180)
    phone = models.CharField(max_length=180)
    email = models.EmailField(blank=True)
    document = models.CharField(max_length=180, blank=True)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        indexes = [
            models.Index(
                fields=["clinic", "active", "full_name", "id"],
                name="owner_clinic_active_name_idx",
            ),
        ]


class Species(ClinicRecord):
    name = models.CharField(max_length=180)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.UniqueConstraint(fields=["clinic", "name"], name="species_name_key"),
        ]


class Breed(ClinicRecord):
    species = models.ForeignKey("patients.Species", on_delete=models.PROTECT)
    name = models.CharField(max_length=180)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.UniqueConstraint(
                fields=["clinic", "species", "name"], name="breed_species_name_key"
            ),
            models.UniqueConstraint(
                fields=["clinic", "species", "id"], name="breed_species_id_key"
            ),
        ]


class Pet(ClinicRecord):
    coat_color = models.CharField(max_length=100, blank=True)
    record_number = models.CharField(max_length=180)
    owner = models.ForeignKey("patients.Owner", on_delete=models.PROTECT)
    name = models.CharField(max_length=180)
    sex = models.CharField(
        max_length=24,
        choices=[("unknown", "Sin dato"), ("male", "Macho"), ("female", "Hembra")],
        default="unknown",
    )
    species = models.ForeignKey("patients.Species", on_delete=models.PROTECT)
    breed = models.ForeignKey("patients.Breed", on_delete=models.PROTECT, null=True, blank=True)
    birth_date = models.DateField(null=True, blank=True)
    estimated_birth = models.BooleanField(default=False)
    reference_weight_kg = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    alert = models.CharField(max_length=255, blank=True)
    notes = models.TextField(blank=True)
    neutered = models.BooleanField(null=True, blank=True)
    deceased_on = models.DateField(null=True, blank=True)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        indexes = [
            models.Index(
                fields=["clinic", "active", "name", "id"],
                name="pet_clinic_active_name_idx",
            ),
            models.Index(
                fields=["clinic", "owner", "active"],
                name="pet_clinic_owner_active_idx",
            ),
            models.Index(
                fields=["clinic", "deceased_on", "name", "id"],
                name="pet_clinic_deceased_name_idx",
            ),
        ]
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(reference_weight_kg__gt=0), name="pet_reference_weight_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(sex__in=["unknown", "male", "female"]), name="pet_sex_valid"
            ),
            models.CheckConstraint(
                condition=models.Q(deceased_on__isnull=True) | models.Q(active=False),
                name="pet_deceased_inactive",
            ),
            models.UniqueConstraint(
                fields=["clinic", "record_number"], name="pet_record_number_key"
            ),
        ]


class Vaccine(ClinicRecord):
    name = models.CharField(max_length=180)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.UniqueConstraint(fields=["clinic", "name"], name="vaccine_name_key"),
        ]


class Vaccination(ClinicRecord):
    pet = models.ForeignKey("patients.Pet", on_delete=models.PROTECT)
    vaccine = models.ForeignKey("patients.Vaccine", on_delete=models.PROTECT)
    encounter = models.ForeignKey(
        "clinical.Encounter", on_delete=models.PROTECT, null=True, blank=True
    )
    administered_on = models.DateField()
    dose = models.CharField(max_length=180, blank=True)
    lot = models.CharField(max_length=180, blank=True)
    next_due_on = models.DateField(null=True, blank=True)
    source = models.CharField(
        max_length=24, choices=[("clinic", "Clínica"), ("reported", "Informada")]
    )
    recorded_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(source__in=["clinic", "reported"]),
                name="vaccination_source_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(next_due_on__gte=models.F("administered_on")),
                name="vaccination_dates_check",
            ),
        ]
