from django.db import models

from clinics.models import ClinicRecord


class Supplier(ClinicRecord):
    business_name = models.CharField(max_length=180)
    tax_id = models.CharField(max_length=180)
    phone = models.CharField(max_length=180, blank=True)
    email = models.EmailField(blank=True)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.UniqueConstraint(fields=["clinic", "tax_id"], name="supplier_tax_key"),
        ]


class SupplierInvoice(ClinicRecord):
    supplier = models.ForeignKey("purchases.Supplier", on_delete=models.PROTECT)
    branch = models.ForeignKey("clinics.Branch", on_delete=models.PROTECT)
    kind = models.CharField(max_length=180)
    point_of_sale = models.CharField(max_length=180)
    number = models.CharField(max_length=180)
    issued_on = models.DateField()
    due_on = models.DateField(null=True, blank=True)
    currency = models.CharField(max_length=3, default="ARS")
    net = models.DecimalField(max_digits=16, decimal_places=2)
    tax = models.DecimalField(max_digits=16, decimal_places=2)
    other = models.DecimalField(max_digits=16, decimal_places=2)
    total = models.DecimalField(max_digits=16, decimal_places=2)
    attachment_key = models.CharField(max_length=500, blank=True)
    status = models.CharField(
        max_length=24,
        choices=[("draft", "Borrador"), ("registered", "Registrada"), ("void", "Anulado")],
        default="draft",
    )
    recorded_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(net__gte=0), name="supplierinvoice_net_range"
            ),
            models.CheckConstraint(
                condition=models.Q(tax__gte=0), name="supplierinvoice_tax_range"
            ),
            models.CheckConstraint(
                condition=models.Q(other__gte=0), name="supplierinvoice_other_range"
            ),
            models.CheckConstraint(
                condition=models.Q(total__gte=0), name="supplierinvoice_total_range"
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=["draft", "registered", "void"]),
                name="supplierinvoice_status_valid",
            ),
            models.UniqueConstraint(
                fields=["clinic", "supplier", "kind", "point_of_sale", "number"],
                name="supplierinvoice_supplier_kind_point_of_sale_number_key",
            ),
            models.CheckConstraint(
                condition=models.Q(due_on__gte=models.F("issued_on")),
                name="supplierinvoice_dates_check",
            ),
            models.CheckConstraint(
                condition=models.Q(total=models.F("net") + models.F("tax") + models.F("other")),
                name="supplierinvoice_scope_check",
            ),
        ]


class SupplierInvoiceLine(ClinicRecord):
    supplier_invoice = models.ForeignKey("purchases.SupplierInvoice", on_delete=models.PROTECT)
    item = models.ForeignKey("catalog.Item", on_delete=models.PROTECT, null=True, blank=True)
    description = models.CharField(max_length=180)
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit_cost = models.DecimalField(max_digits=16, decimal_places=2)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(quantity__gt=0), name="supplierinvoiceline_quantity_range"
            ),
            models.CheckConstraint(
                condition=models.Q(unit_cost__gte=0), name="supplierinvoiceline_unit_cost_range"
            ),
        ]
