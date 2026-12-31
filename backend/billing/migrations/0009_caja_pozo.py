from importlib import import_module

from django.db import migrations, models


tenant_fk = import_module("billing.migrations.0005_cash_sessions").tenant_fk
TENANT_LINKS = [
    ("billing_payment", "cash_session_id", "billing_cashsession"),
    ("billing_refund", "cash_session_id", "billing_cashsession"),
]


class Migration(migrations.Migration):
    dependencies = [("billing", "0008_remove_cashsession_cashsession_single_open_key_and_more")]
    operations = [
        migrations.AddField(
            model_name="cashmovement", name="change_left",
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=16, null=True),
        ),
        *(tenant_fk(*args) for args in TENANT_LINKS),
    ]
