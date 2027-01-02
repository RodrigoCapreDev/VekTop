from django.db import migrations, models


def infer_category(code, name, kind):
    if kind == "discount":
        return "discount"
    upper = (code or "").upper()
    text = f"{code or ''} {name or ''}".lower()
    if upper.startswith("QX-") or "cirug" in text or "esteriliz" in text or "castrac" in text:
        return "surgery"
    if upper.startswith("VAC-") or "vacun" in text or "quíntuple" in text or "quintuple" in text or "antirráb" in text or "antirrab" in text:
        return "vaccine"
    if upper.startswith("LAB-") or "laborat" in text or "hemogram" in text or "análisis" in text or "analisis" in text or "ecograf" in text or "radiograf" in text or "bioquím" in text or "bioquim" in text:
        return "laboratory"
    if upper.startswith("CONS-") or "consulta" in text or "control " in text:
        return "consultation"
    if upper.startswith("MAN-") or "maniobr" in text or "curación" in text or "curacion" in text or "sutura" in text or "limpieza" in text or "aplicación" in text or "aplicacion" in text:
        return "procedure"
    if upper.startswith("ALIM-") or "alimento" in text or "balanceado" in text or "royal" in text or "pro plan" in text:
        return "food"
    if upper.startswith("INS-") or kind == "supply":
        return "medical_supply"
    if upper.startswith("PET-") or "collar" in text or "correa" in text or "juguete" in text:
        return "pet_shop"
    if kind == "service":
        return "consultation"
    return "pharmacy"


def backfill_categories(apps, schema_editor):
    Item = apps.get_model("catalog", "Item")
    for item in Item.objects.all().iterator():
        item.category = infer_category(item.code, item.name, item.kind)
        item.save(update_fields=["category"])


class Migration(migrations.Migration):
    dependencies = [
        ("catalog", "0003_discount_items"),
    ]

    operations = [
        migrations.AddField(
            model_name="item",
            name="category",
            field=models.CharField(
                choices=[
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
                ],
                default="other",
                max_length=32,
            ),
        ),
        migrations.RunPython(backfill_categories, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="item",
            constraint=models.CheckConstraint(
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
        ),
    ]
