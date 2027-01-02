from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("patients", "0003_pet_coat_color"),
    ]

    operations = [
        migrations.AddIndex(
            model_name="owner",
            index=models.Index(
                fields=["clinic", "active", "full_name", "id"],
                name="owner_clinic_active_name_idx",
            ),
        ),
        migrations.AddIndex(
            model_name="pet",
            index=models.Index(
                fields=["clinic", "active", "name", "id"],
                name="pet_clinic_active_name_idx",
            ),
        ),
        migrations.AddIndex(
            model_name="pet",
            index=models.Index(
                fields=["clinic", "owner", "active"],
                name="pet_clinic_owner_active_idx",
            ),
        ),
    ]
