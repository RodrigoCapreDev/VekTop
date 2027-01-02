from django.db import models

from clinics.models import ClinicRecord


class Item(ClinicRecord):
    CATEGORY_CHOICES = [
        ("consultation", "Consultas"),
        ("procedure", "Maniobras"),
        ("surgery", "Cirugías"),
        ("laboratory", "Laboratorio"),
        ("vaccine", "Vacunas"),
        ("medical_supply", "Insumos médicos"),
        ("pharmacy", "Farmacia"),
        ("food", "Alimentos"),
        ("pet_shop", "Pet shop"),
        ("discount", "Descuentos"),
        ("other", "Otros"),
    ]
    CATEGORY_TO_KIND = {
        "consultation": "service",
        "procedure": "service",
        "surgery": "service",
        "laboratory": "service",
        "vaccine": "supply",
        "medical_supply": "supply",
        "pharmacy": "product",
        "food": "product",
        "pet_shop": "product",
        "discount": "discount",
    }
    KIND_DEFAULT_CATEGORY = {
        "service": "consultation",
        "supply": "medical_supply",
        "product": "pharmacy",
        "discount": "discount",
    }
    CATEGORY_DEFAULT_UNIT = {
        "consultation": "consulta",
        "procedure": "maniobra",
        "surgery": "procedimiento",
        "laboratory": "estudio",
        "vaccine": "dosis",
        "medical_supply": "unidad",
        "pharmacy": "unidad",
        "food": "bolsa",
        "pet_shop": "unidad",
        "discount": "descuento",
        "other": "unidad",
    }
    CATEGORY_CODE_PREFIX = {
        "consultation": "CONS",
        "procedure": "MAN",
        "surgery": "QX",
        "laboratory": "LAB",
        "vaccine": "VAC",
        "medical_supply": "INS",
        "pharmacy": "FARM",
        "food": "ALIM",
        "pet_shop": "PET",
        "discount": "DESC",
        "other": "ITEM",
    }

    code = models.CharField(max_length=180)
    name = models.CharField(max_length=180)
    kind = models.CharField(
        max_length=24,
        choices=[
            ("service", "Servicio"),
            ("supply", "Insumo"),
            ("product", "Producto"),
            ("discount", "Descuento"),
        ],
    )
    category = models.CharField(
        max_length=32,
        choices=CATEGORY_CHOICES,
        default="other",
    )
    unit = models.CharField(max_length=180)
    current_price = models.DecimalField(max_digits=16, decimal_places=2)
    discount_percent = models.DecimalField(
        max_digits=5, decimal_places=2, null=True, blank=True
    )
    applies_to_kind = models.CharField(
        max_length=24,
        blank=True,
        default="",
        choices=[
            ("", "Toda la venta"),
            ("service", "Servicios"),
            ("supply", "Insumos"),
            ("product", "Productos"),
        ],
    )
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(kind__in=["service", "supply", "product", "discount"]),
                name="item_kind_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(
                    category__in=[
                        "consultation",
                        "procedure",
                        "surgery",
                        "laboratory",
                        "vaccine",
                        "medical_supply",
                        "pharmacy",
                        "food",
                        "pet_shop",
                        "discount",
                        "other",
                    ]
                ),
                name="item_category_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(current_price__gte=0), name="item_current_price_range"
            ),
            models.CheckConstraint(
                condition=models.Q(discount_percent__isnull=True)
                | (models.Q(discount_percent__gt=0) & models.Q(discount_percent__lte=100)),
                name="item_discount_percent_range",
            ),
            models.CheckConstraint(
                condition=models.Q(applies_to_kind__in=["", "service", "supply", "product"]),
                name="item_applies_to_kind_valid",
            ),
            models.UniqueConstraint(fields=["clinic", "code"], name="item_code_key"),
        ]


class Estimate(ClinicRecord):
    surgery = models.ForeignKey("surgery.Surgery", on_delete=models.PROTECT)
    version = models.PositiveIntegerField(default=1)
    status = models.CharField(
        max_length=24,
        choices=[
            ("draft", "Borrador"),
            ("issued", "Emitido"),
            ("accepted", "Aceptado"),
            ("rejected", "Rechazado"),
            ("expired", "Vencido"),
        ],
        default="draft",
    )
    currency = models.CharField(max_length=3, default="ARS")
    issued_at = models.DateTimeField(null=True, blank=True)
    valid_until = models.DateField(null=True, blank=True)
    accepted_at = models.DateTimeField(null=True, blank=True)
    deposit_required = models.DecimalField(max_digits=16, decimal_places=2, default=0)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(version__gte=1), name="estimate_version_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(
                    status__in=["draft", "issued", "accepted", "rejected", "expired"]
                ),
                name="estimate_status_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(deposit_required__gte=0), name="estimate_deposit_required_range"
            ),
            models.UniqueConstraint(
                fields=["clinic", "surgery", "version"], name="estimate_surgery_version_key"
            ),
            models.UniqueConstraint(
                fields=["clinic", "surgery"],
                condition=models.Q(status="accepted"),
                name="accepted_estimate_key",
            ),
        ]


class EstimateLine(ClinicRecord):
    estimate = models.ForeignKey("catalog.Estimate", on_delete=models.PROTECT)
    item = models.ForeignKey("catalog.Item", on_delete=models.PROTECT)
    description = models.CharField(max_length=180)
    quantity = models.DecimalField(max_digits=12, decimal_places=3)
    unit_price = models.DecimalField(max_digits=16, decimal_places=2)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(quantity__gt=0), name="estimateline_quantity_range"
            ),
            models.CheckConstraint(
                condition=models.Q(unit_price__gte=0), name="estimateline_unit_price_range"
            ),
        ]
