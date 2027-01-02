from django.db import models

from clinics.models import ClinicRecord


class ServiceOrder(ClinicRecord):
    counter_pet = models.ForeignKey(
        "patients.Pet", on_delete=models.PROTECT, null=True, blank=True
    )
    encounter = models.OneToOneField(
        "clinical.Encounter", on_delete=models.PROTECT, null=True, blank=True
    )
    owner = models.ForeignKey(
        "patients.Owner", on_delete=models.PROTECT, null=True, blank=True
    )
    status = models.CharField(
        max_length=24,
        choices=[("open", "Abierta"), ("closed", "Cerrada"), ("void", "Anulado")],
        default="open",
    )
    currency = models.CharField(max_length=3, default="ARS")
    closed_at = models.DateTimeField(null=True, blank=True)
    closed_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, null=True, blank=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(status__in=["open", "closed", "void"]),
                name="serviceorder_status_valid",
            ),
        ]


class OrderLine(ClinicRecord):
    order = models.ForeignKey("billing.ServiceOrder", on_delete=models.PROTECT)
    item = models.ForeignKey("catalog.Item", on_delete=models.PROTECT)
    description = models.CharField(max_length=180)
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit_price = models.DecimalField(max_digits=16, decimal_places=2)
    added_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(quantity__gt=0), name="orderline_quantity_range"
            ),
        ]


class InternalDocument(ClinicRecord):
    order = models.ForeignKey("billing.ServiceOrder", on_delete=models.PROTECT)
    series = models.CharField(max_length=180)
    number = models.CharField(max_length=180)
    issued_at = models.DateTimeField()
    recipient = models.CharField(max_length=180)
    total = models.DecimalField(max_digits=16, decimal_places=2)
    status = models.CharField(
        max_length=24, choices=[("issued", "Emitido"), ("void", "Anulado")], default="issued"
    )
    void_reason = models.TextField(blank=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(total__gte=0), name="internaldocument_total_range"
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=["issued", "void"]),
                name="internaldocument_status_valid",
            ),
            models.UniqueConstraint(
                fields=["clinic", "series", "number"], name="internaldocument_series_number_key"
            ),
            models.UniqueConstraint(
                fields=["clinic", "order"],
                condition=models.Q(status="issued"),
                name="internaldocument_issued_key",
            ),
        ]


class SalesInvoice(ClinicRecord):
    order = models.ForeignKey("billing.ServiceOrder", on_delete=models.PROTECT)
    issuer_tax_id = models.CharField(max_length=180)
    kind = models.CharField(max_length=180)
    point_of_sale = models.CharField(max_length=180)
    number = models.CharField(max_length=180)
    issued_on = models.DateField()
    recipient = models.CharField(max_length=180)
    total = models.DecimalField(max_digits=16, decimal_places=2)
    status = models.CharField(
        max_length=24, choices=[("issued", "Emitido"), ("void", "Anulado")], default="issued"
    )
    external_ref = models.CharField(max_length=180, blank=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(total__gte=0), name="salesinvoice_total_range"
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=["issued", "void"]), name="salesinvoice_status_valid"
            ),
            models.UniqueConstraint(
                fields=["clinic", "issuer_tax_id", "kind", "point_of_sale", "number"],
                name="salesinvoice_issuer_tax_kind_point_of_sale_number_key",
            ),
            models.UniqueConstraint(
                fields=["clinic", "order"],
                condition=models.Q(status="issued"),
                name="salesinvoice_issued_key",
            ),
        ]


class Payment(ClinicRecord):
    cash_session = models.ForeignKey("billing.CashSession", null=True, blank=True, on_delete=models.PROTECT)
    owner = models.ForeignKey(
        "patients.Owner", on_delete=models.PROTECT, null=True, blank=True
    )
    estimate = models.ForeignKey(
        "catalog.Estimate", on_delete=models.PROTECT, null=True, blank=True
    )
    kind = models.CharField(max_length=24, choices=[("payment", "Cobro"), ("deposit", "Seña")])
    paid_at = models.DateTimeField()
    method = models.CharField(max_length=180)
    currency = models.CharField(max_length=3, default="ARS")
    amount = models.DecimalField(max_digits=16, decimal_places=2)
    reference = models.CharField(max_length=180, blank=True)
    received_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(kind__in=["payment", "deposit"]), name="payment_kind_valid"
            ),
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="payment_amount_range"),
            models.CheckConstraint(
                condition=models.Q(kind="deposit", estimate__isnull=False)
                | models.Q(kind="payment", estimate__isnull=True),
                name="payment_dates_check",
            ),
        ]


class Allocation(ClinicRecord):
    payment = models.ForeignKey("billing.Payment", on_delete=models.PROTECT)
    order = models.ForeignKey("billing.ServiceOrder", on_delete=models.PROTECT)
    amount = models.DecimalField(max_digits=16, decimal_places=2)
    applied_at = models.DateTimeField()
    reversed_at = models.DateTimeField(null=True, blank=True)
    reversal_reason = models.TextField(blank=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0), name="allocation_amount_range"
            ),
        ]


class Refund(ClinicRecord):
    cash_session = models.ForeignKey("billing.CashSession", null=True, blank=True, on_delete=models.PROTECT)
    payment = models.ForeignKey("billing.Payment", on_delete=models.PROTECT)
    amount = models.DecimalField(max_digits=16, decimal_places=2)
    refunded_at = models.DateTimeField()
    reason = models.TextField()
    authorized_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="refund_amount_range"),
        ]


class CashRegister(ClinicRecord):
    class Kind(models.TextChoices):
        DAILY = "daily", "Diaria"
        PERIODIC = "periodic", "Periódica"

    branch = models.ForeignKey("clinics.Branch", on_delete=models.PROTECT)
    name = models.CharField(max_length=60)
    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.DAILY)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.UniqueConstraint(models.F("branch"), models.functions.Lower("name"),
                                    name="register_clinic_name_key"),
            models.CheckConstraint(
                condition=models.Q(kind__in=["daily", "periodic"]),
                name="cashregister_kind_valid",
            ),
        ]


class CashSession(ClinicRecord):
    register = models.ForeignKey(CashRegister, on_delete=models.PROTECT)
    name = models.CharField(max_length=60, default="Principal")
    branch = models.ForeignKey("clinics.Branch", on_delete=models.PROTECT)
    business_date = models.DateField()
    status = models.CharField(
        max_length=24,
        choices=[("open", "Abierta"), ("closed", "Cerrada")],
        default="open",
    )
    opened_at = models.DateTimeField()
    opened_by = models.ForeignKey(
        "accounts.User", on_delete=models.PROTECT, related_name="opened_cash_sessions"
    )
    opening_amount = models.DecimalField(max_digits=16, decimal_places=2, default=0)
    opening_notes = models.TextField(blank=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    closed_by = models.ForeignKey(
        "accounts.User",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="closed_cash_sessions",
    )
    counted_cash = models.DecimalField(max_digits=16, decimal_places=2, null=True, blank=True)
    expected_cash = models.DecimalField(max_digits=16, decimal_places=2, null=True, blank=True)
    expected_non_cash = models.DecimalField(max_digits=16, decimal_places=2, null=True, blank=True)
    expected_total = models.DecimalField(max_digits=16, decimal_places=2, null=True, blank=True)
    difference = models.DecimalField(max_digits=16, decimal_places=2, null=True, blank=True)
    closing_notes = models.TextField(blank=True)
    summary_snapshot = models.JSONField(default=dict, blank=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(status__in=["open", "closed"]),
                name="cashsession_status_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(opening_amount__gte=0),
                name="cashsession_opening_amount_range",
            ),
            models.CheckConstraint(
                condition=models.Q(counted_cash__isnull=True) | models.Q(counted_cash__gte=0),
                name="cashsession_counted_cash_range",
            ),
            models.UniqueConstraint(
                fields=["register"],
                condition=models.Q(status="open"),
                name="cashsession_open_register_key",
            ),
        ]


class CashMovement(ClinicRecord):
    change_left = models.DecimalField(max_digits=16, decimal_places=2, null=True, blank=True)
    transfer_id = models.UUIDField(null=True, blank=True, db_index=True)
    session = models.ForeignKey("billing.CashSession", on_delete=models.PROTECT)
    kind = models.CharField(
        max_length=16, choices=[("in", "Ingreso"), ("out", "Egreso")]
    )
    method = models.CharField(max_length=60, default="Efectivo")
    category = models.CharField(max_length=60, blank=True, default="")
    reference = models.CharField(max_length=120, blank=True, default="")
    amount = models.DecimalField(max_digits=16, decimal_places=2)
    description = models.CharField(max_length=240)
    occurred_at = models.DateTimeField()
    recorded_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(kind__in=["in", "out"]),
                name="cashmovement_kind_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(amount__gt=0),
                name="cashmovement_amount_range",
            ),
        ]
