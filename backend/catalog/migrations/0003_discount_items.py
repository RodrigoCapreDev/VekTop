from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("catalog", "0002_initial"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="item",
            name="item_kind_valid",
        ),
        migrations.AddField(
            model_name="item",
            name="applies_to_kind",
            field=models.CharField(
                blank=True,
                choices=[
                    ("", "Toda la venta"),
                    ("service", "Servicios"),
                    ("supply", "Insumos"),
                    ("product", "Productos"),
                ],
                default="",
                max_length=24,
            ),
        ),
        migrations.AddField(
            model_name="item",
            name="discount_percent",
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=5, null=True),
        ),
        migrations.AlterField(
            model_name="item",
            name="kind",
            field=models.CharField(
                choices=[
                    ("service", "Servicio"),
                    ("supply", "Insumo"),
                    ("product", "Producto"),
                    ("discount", "Descuento"),
                ],
                max_length=24,
            ),
        ),
        migrations.AddConstraint(
            model_name="item",
            constraint=models.CheckConstraint(
                condition=models.Q(("kind__in", ["service", "supply", "product", "discount"])),
                name="item_kind_valid",
            ),
        ),
        migrations.AddConstraint(
            model_name="item",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    ("discount_percent__isnull", True),
                    models.Q(("discount_percent__gt", 0), ("discount_percent__lte", 100)),
                    _connector="OR",
                ),
                name="item_discount_percent_range",
            ),
        ),
        migrations.AddConstraint(
            model_name="item",
            constraint=models.CheckConstraint(
                condition=models.Q(("applies_to_kind__in", ["", "service", "supply", "product"])),
                name="item_applies_to_kind_valid",
            ),
        ),
    ]
