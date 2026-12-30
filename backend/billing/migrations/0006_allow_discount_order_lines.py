from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("billing", "0005_cash_sessions"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="orderline",
            name="orderline_unit_price_range",
        ),
    ]
