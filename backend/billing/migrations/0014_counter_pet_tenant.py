from importlib import import_module

from django.db import migrations


TENANT_LINKS = [
    ("billing_serviceorder", "counter_pet_id", "patients_pet"),
]
tenant_key = import_module("clinics.migrations.0002_postgres_integrity").tenant_key


class Migration(migrations.Migration):
    dependencies = [
        ("billing", "0013_serviceorder_counter_pet"),
    ]

    operations = [tenant_key(*link) for link in TENANT_LINKS]
