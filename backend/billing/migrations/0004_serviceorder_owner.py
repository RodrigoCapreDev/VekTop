"""Permite asociar ServiceOrder directamente al cliente para ventas de mostrador."""
import django.db.models.deletion
from django.db import migrations, models


TENANT_LINKS = [
    ("billing_serviceorder", "owner_id", "patients_owner"),
]


def populate_order_owner(apps, schema_editor):
    ServiceOrder = apps.get_model("billing", "ServiceOrder")
    for order in ServiceOrder.objects.select_related("encounter").all():
        if order.owner_id is None and order.encounter_id is not None:
            order.owner_id = order.encounter.owner_id
            order.save(update_fields=["owner"])


class Migration(migrations.Migration):
    dependencies = [
        ("billing", "0003_initial"),
        ("clinics", "0002_postgres_integrity"),
        ("patients", "0001_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="serviceorder",
            name="encounter",
            field=models.OneToOneField(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                to="clinical.encounter",
            ),
        ),
        migrations.AddField(
            model_name="serviceorder",
            name="owner",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                to="patients.owner",
            ),
        ),
        migrations.RunPython(populate_order_owner, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="serviceorder",
            name="owner",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                to="patients.owner",
            ),
        ),
        migrations.RunSQL(
            "ALTER TABLE billing_serviceorder "
            "ADD CONSTRAINT billing_serviceorder_owner_id_tenant "
            "FOREIGN KEY (clinic_id, owner_id) REFERENCES patients_owner (clinic_id, id) "
            "DEFERRABLE INITIALLY DEFERRED",
            "ALTER TABLE billing_serviceorder DROP CONSTRAINT billing_serviceorder_owner_id_tenant",
        ),
    ]
