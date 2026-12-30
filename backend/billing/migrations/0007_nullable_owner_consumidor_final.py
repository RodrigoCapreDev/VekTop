import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("billing", "0006_allow_discount_order_lines"),
        ("patients", "0001_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="payment",
            name="owner",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                to="patients.owner",
            ),
        ),
        migrations.AlterField(
            model_name="serviceorder",
            name="owner",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                to="patients.owner",
            ),
        ),
    ]
