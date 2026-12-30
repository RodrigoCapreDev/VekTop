"""Agrega CashSession y CashMovement para apertura, movimientos y cierre diario de caja."""
import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


TENANT_LINKS = [
    ("billing_cashsession", "branch_id", "clinics_branch"),
    ("billing_cashsession", "opened_by_id", "accounts_user"),
    ("billing_cashsession", "closed_by_id", "accounts_user"),
    ("billing_cashmovement", "session_id", "billing_cashsession"),
    ("billing_cashmovement", "recorded_by_id", "accounts_user"),
]


def tenant_fk(table, column, target):
    name = f"{table}_{column}_tenant"
    return migrations.RunSQL(
        f"ALTER TABLE {table} ADD CONSTRAINT {name} "
        f"FOREIGN KEY (clinic_id, {column}) REFERENCES {target} (clinic_id, id) "
        "DEFERRABLE INITIALLY DEFERRED",
        f"ALTER TABLE {table} DROP CONSTRAINT {name}",
    )


class Migration(migrations.Migration):
    dependencies = [
        ("billing", "0004_serviceorder_owner"),
        ("clinics", "0002_postgres_integrity"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="CashSession",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("business_date", models.DateField()),
                ("status", models.CharField(choices=[("open", "Abierta"), ("closed", "Cerrada")], default="open", max_length=24)),
                ("opened_at", models.DateTimeField()),
                ("opening_amount", models.DecimalField(decimal_places=2, default=0, max_digits=16)),
                ("opening_notes", models.TextField(blank=True)),
                ("closed_at", models.DateTimeField(blank=True, null=True)),
                ("counted_cash", models.DecimalField(blank=True, decimal_places=2, max_digits=16, null=True)),
                ("expected_cash", models.DecimalField(blank=True, decimal_places=2, max_digits=16, null=True)),
                ("expected_non_cash", models.DecimalField(blank=True, decimal_places=2, max_digits=16, null=True)),
                ("expected_total", models.DecimalField(blank=True, decimal_places=2, max_digits=16, null=True)),
                ("difference", models.DecimalField(blank=True, decimal_places=2, max_digits=16, null=True)),
                ("closing_notes", models.TextField(blank=True)),
                ("summary_snapshot", models.JSONField(blank=True, default=dict)),
                ("branch", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="clinics.branch")),
                ("clinic", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="clinics.clinic")),
                ("closed_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="closed_cash_sessions", to=settings.AUTH_USER_MODEL)),
                ("opened_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="opened_cash_sessions", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "abstract": False,
                "constraints": [
                    models.UniqueConstraint(fields=("clinic", "id"), name="cashsession_clinic_id_key"),
                    models.CheckConstraint(condition=models.Q(("status__in", ["open", "closed"])), name="cashsession_status_valid"),
                    models.CheckConstraint(condition=models.Q(("opening_amount__gte", 0)), name="cashsession_opening_amount_range"),
                    models.CheckConstraint(condition=models.Q(("counted_cash__isnull", True), ("counted_cash__gte", 0), _connector="OR"), name="cashsession_counted_cash_range"),
                    models.UniqueConstraint(condition=models.Q(("status", "open")), fields=("clinic",), name="cashsession_single_open_key"),
                ],
            },
        ),
        migrations.CreateModel(
            name="CashMovement",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("kind", models.CharField(choices=[("in", "Ingreso"), ("out", "Egreso")], max_length=16)),
                ("amount", models.DecimalField(decimal_places=2, max_digits=16)),
                ("description", models.CharField(max_length=240)),
                ("occurred_at", models.DateTimeField()),
                ("clinic", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="clinics.clinic")),
                ("recorded_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
                ("session", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to="billing.cashsession")),
            ],
            options={
                "abstract": False,
                "constraints": [
                    models.UniqueConstraint(fields=("clinic", "id"), name="cashmovement_clinic_id_key"),
                    models.CheckConstraint(condition=models.Q(("kind__in", ["in", "out"])), name="cashmovement_kind_valid"),
                    models.CheckConstraint(condition=models.Q(("amount__gt", 0)), name="cashmovement_amount_range"),
                ],
            },
        ),
        *(tenant_fk(*args) for args in TENANT_LINKS),
    ]
