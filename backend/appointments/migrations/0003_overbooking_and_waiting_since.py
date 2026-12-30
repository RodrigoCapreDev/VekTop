"""Agrega sobreturnos (is_overbooking) y marca de inicio de espera (waiting_since)."""
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("appointments", "0002_initial"),
        ("clinics", "0002_postgres_integrity"),
    ]

    operations = [
        migrations.AddField(
            model_name="appointment",
            name="is_overbooking",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="appointment",
            name="waiting_since",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.RunSQL(
            """ALTER TABLE appointments_appointment
               DROP CONSTRAINT appointment_veterinarian_available;
               ALTER TABLE appointments_appointment
               ADD CONSTRAINT appointment_veterinarian_available
               EXCLUDE USING gist (clinic_id WITH =, veterinarian_id WITH =,
                   tstzrange(starts_at, ends_at, '[)') WITH &&)
               WHERE (status <> 'cancelled' AND NOT is_overbooking);
               ALTER TABLE appointments_appointment
               DROP CONSTRAINT appointment_room_available;
               ALTER TABLE appointments_appointment
               ADD CONSTRAINT appointment_room_available
               EXCLUDE USING gist (clinic_id WITH =, room_id WITH =,
                   tstzrange(starts_at, ends_at, '[)') WITH &&)
               WHERE (status <> 'cancelled' AND NOT is_overbooking);""",
            """ALTER TABLE appointments_appointment
               DROP CONSTRAINT appointment_veterinarian_available;
               ALTER TABLE appointments_appointment
               ADD CONSTRAINT appointment_veterinarian_available
               EXCLUDE USING gist (clinic_id WITH =, veterinarian_id WITH =,
                   tstzrange(starts_at, ends_at, '[)') WITH &&)
               WHERE (status <> 'cancelled');
               ALTER TABLE appointments_appointment
               DROP CONSTRAINT appointment_room_available;
               ALTER TABLE appointments_appointment
               ADD CONSTRAINT appointment_room_available
               EXCLUDE USING gist (clinic_id WITH =, room_id WITH =,
                   tstzrange(starts_at, ends_at, '[)') WITH &&)
               WHERE (status <> 'cancelled');""",
        ),
    ]
