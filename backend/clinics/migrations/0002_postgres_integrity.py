"""Claves de clínica y exclusiones de agenda. Referencias congeladas al crear el esquema."""
from django.db import migrations


LINKS = [
    ("accounts_auditevent", "actor_id", "accounts_user"),
    ("patients_breed", "species_id", "patients_species"),
    ("patients_pet", "owner_id", "patients_owner"),
    ("patients_pet", "species_id", "patients_species"),
    ("patients_pet", "breed_id", "patients_breed"),
    ("patients_vaccination", "pet_id", "patients_pet"),
    ("patients_vaccination", "vaccine_id", "patients_vaccine"),
    ("patients_vaccination", "encounter_id", "clinical_encounter"),
    ("patients_vaccination", "recorded_by_id", "accounts_user"),
    ("appointments_room", "branch_id", "clinics_branch"),
    ("appointments_shift", "veterinarian_id", "accounts_veterinarian"),
    ("appointments_shift", "room_id", "appointments_room"),
    ("appointments_block", "veterinarian_id", "accounts_veterinarian"),
    ("appointments_block", "room_id", "appointments_room"),
    ("appointments_appointment", "pet_id", "patients_pet"),
    ("appointments_appointment", "owner_id", "patients_owner"),
    ("appointments_appointment", "veterinarian_id", "accounts_veterinarian"),
    ("appointments_appointment", "room_id", "appointments_room"),
    ("appointments_appointment", "created_by_id", "accounts_user"),
    ("appointments_reminder", "appointment_id", "appointments_appointment"),
    ("clinical_encounter", "pet_id", "patients_pet"),
    ("clinical_encounter", "owner_id", "patients_owner"),
    ("clinical_encounter", "veterinarian_id", "accounts_veterinarian"),
    ("clinical_encounter", "room_id", "appointments_room"),
    ("clinical_clinicalnote", "encounter_id", "clinical_encounter"),
    ("clinical_clinicalnote", "author_id", "accounts_veterinarian"),
    ("surgery_surgery", "surgery_type_id", "surgery_surgerytype"),
    ("surgery_surgery", "confirmed_by_id", "accounts_user"),
    ("surgery_preop", "surgery_id", "surgery_surgery"),
    ("surgery_preop", "veterinarian_id", "accounts_veterinarian"),
    ("surgery_surgeryreport", "surgery_id", "surgery_surgery"),
    ("surgery_surgeryreport", "encounter_id", "clinical_encounter"),
    ("surgery_surgeryreport", "surgeon_id", "accounts_veterinarian"),
    ("catalog_estimate", "surgery_id", "surgery_surgery"),
    ("catalog_estimateline", "estimate_id", "catalog_estimate"),
    ("catalog_estimateline", "item_id", "catalog_item"),
    ("billing_serviceorder", "closed_by_id", "accounts_user"),
    ("billing_orderline", "order_id", "billing_serviceorder"),
    ("billing_orderline", "item_id", "catalog_item"),
    ("billing_orderline", "added_by_id", "accounts_user"),
    ("billing_internaldocument", "order_id", "billing_serviceorder"),
    ("billing_salesinvoice", "order_id", "billing_serviceorder"),
    ("billing_payment", "owner_id", "patients_owner"),
    ("billing_payment", "estimate_id", "catalog_estimate"),
    ("billing_payment", "received_by_id", "accounts_user"),
    ("billing_allocation", "payment_id", "billing_payment"),
    ("billing_allocation", "order_id", "billing_serviceorder"),
    ("billing_refund", "payment_id", "billing_payment"),
    ("billing_refund", "authorized_by_id", "accounts_user"),
    ("purchases_supplierinvoice", "supplier_id", "purchases_supplier"),
    ("purchases_supplierinvoice", "branch_id", "clinics_branch"),
    ("purchases_supplierinvoice", "recorded_by_id", "accounts_user"),
    ("purchases_supplierinvoiceline", "supplier_invoice_id", "purchases_supplierinvoice"),
    ("purchases_supplierinvoiceline", "item_id", "catalog_item"),
    ("accounts_veterinarian", "user_id", "accounts_user"),
    ("clinical_encounter", "appointment_id", "appointments_appointment"),
    ("surgery_surgery", "appointment_id", "appointments_appointment"),
    ("billing_serviceorder", "encounter_id", "clinical_encounter"),
]


def tenant_key(table, column, target):
    name = f"{table}_{column}_tenant"
    return migrations.RunSQL(
        f"ALTER TABLE {table} ADD CONSTRAINT {name} "
        f"FOREIGN KEY (clinic_id, {column}) REFERENCES {target} (clinic_id, id) "
        "DEFERRABLE INITIALLY DEFERRED",
        f"ALTER TABLE {table} DROP CONSTRAINT {name}",
    )


def reserve(resource):
    name = f"appointment_{resource}_available"
    return migrations.RunSQL(
        f"""ALTER TABLE appointments_appointment ADD CONSTRAINT {name}
            EXCLUDE USING gist (clinic_id WITH =, {resource}_id WITH =,
                tstzrange(starts_at, ends_at, '[)') WITH &&)
            WHERE (status <> 'cancelled')""",
        f"ALTER TABLE appointments_appointment DROP CONSTRAINT {name}",
    )


def availability(resource):
    name = f"shift_{resource}_available"
    return migrations.RunSQL(
        f"""ALTER TABLE appointments_shift ADD CONSTRAINT {name}
            EXCLUDE USING gist (clinic_id WITH =, {resource}_id WITH =, weekday WITH =,
                daterange(valid_from, valid_to, '[]') WITH &&,
                numrange(EXTRACT(EPOCH FROM start_local), EXTRACT(EPOCH FROM end_local), '[)') WITH &&)""",
        f"ALTER TABLE appointments_shift DROP CONSTRAINT {name}",
    )


class Migration(migrations.Migration):
    dependencies = [
        ("clinics", "0001_initial"),
        ("accounts", "0001_initial"),
        ("patients", "0001_initial"),
        ("appointments", "0002_initial"),
        ("clinical", "0002_initial"),
        ("surgery", "0001_initial"),
        ("catalog", "0002_initial"),
        ("billing", "0003_initial"),
        ("purchases", "0001_initial"),
    ]

    operations = [
        # No quitar una extensión compartida al revertir la migración.
        migrations.RunSQL("CREATE EXTENSION IF NOT EXISTS btree_gist", migrations.RunSQL.noop),
        *(tenant_key(*args) for args in LINKS),
        migrations.RunSQL(
            """ALTER TABLE patients_pet ADD CONSTRAINT pet_breed_species
               FOREIGN KEY (clinic_id, species_id, breed_id)
               REFERENCES patients_breed (clinic_id, species_id, id)
               DEFERRABLE INITIALLY DEFERRED""",
            "ALTER TABLE patients_pet DROP CONSTRAINT pet_breed_species",
        ),
        reserve("veterinarian"),
        reserve("room"),
        reserve("pet"),
        availability("veterinarian"),
        availability("room"),
    ]
