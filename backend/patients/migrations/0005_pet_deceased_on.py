from django.db import migrations, models

from patients.deceased import backfill_deceased_pets


def migrate_deceased_from_notes(apps, schema_editor):
    Pet = apps.get_model("patients", "Pet")
    backfill_deceased_pets(Pet)


class Migration(migrations.Migration):
    dependencies = [
        ("patients", "0004_directory_indexes"),
    ]

    operations = [
        migrations.AddField(
            model_name="pet",
            name="deceased_on",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.RunPython(migrate_deceased_from_notes, migrations.RunPython.noop),
        migrations.AddIndex(
            model_name="pet",
            index=models.Index(
                fields=["clinic", "deceased_on", "name", "id"],
                name="pet_clinic_deceased_name_idx",
            ),
        ),
        migrations.AddConstraint(
            model_name="pet",
            constraint=models.CheckConstraint(
                condition=models.Q(("deceased_on__isnull", True)) | models.Q(("active", False)),
                name="pet_deceased_inactive",
            ),
        ),
    ]
