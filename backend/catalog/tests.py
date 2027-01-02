import json
from decimal import Decimal

from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APITestCase

from accounts.models import User
from catalog.models import Item
from clinics.models import Clinic


class CatalogApiTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(name="Clínica A")
        self.admin = User.objects.create_user(
            "admin@a.test", clinic=self.clinic, role="admin", full_name="Admin"
        )
        self.reception = User.objects.create_user(
            "recep@a.test", clinic=self.clinic, role="receptionist", full_name="Recep"
        )

    def test_catalog_crud_permissions_and_unique_code(self):
        self.client.force_authenticate(self.reception)
        forbidden = self.client.post(
            "/api/items/",
            {
                "code": "con-gen",
                "name": "Consulta general",
                "kind": "service",
                "unit": "consulta",
                "current_price": "18000.00",
            },
            format="json",
        )
        self.assertEqual(forbidden.status_code, 403)

        self.client.force_authenticate(self.admin)
        created = self.client.post(
            "/api/items/",
            {
                "code": "con-gen",
                "name": "Consulta general",
                "kind": "service",
                "unit": "consulta",
                "current_price": "18000.00",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data["code"], "CON-GEN")
        self.assertEqual(created.data["category"], "consultation")
        item_id = created.data["id"]

        # Duplicate code rejected case-insensitively
        dup = self.client.post(
            "/api/items/",
            {
                "code": "CON-GEN",
                "name": "Otra consulta",
                "kind": "service",
                "unit": "consulta",
                "current_price": "10000.00",
            },
            format="json",
        )
        self.assertEqual(dup.status_code, 400)

        # Update price and filter
        patched = self.client.patch(
            f"/api/items/{item_id}/", {"current_price": "21500.00"}, format="json"
        )
        self.assertEqual(patched.status_code, 200, patched.data)
        self.assertEqual(len(self.client.get("/api/items/?q=CON-GEN").data), 1)
        self.assertEqual(len(self.client.get("/api/items/?kind=product").data), 0)
        self.assertEqual(len(self.client.get("/api/items/?category=consultation").data), 1)
        self.assertEqual(len(self.client.get("/api/items/?category=pharmacy").data), 0)

        # Soft archive
        self.assertEqual(self.client.delete(f"/api/items/{item_id}/").status_code, 204)
        self.assertEqual(self.client.get("/api/items/").data, [])

        # Discount catalog item (10% OFF on products) + validation
        bad_disc = self.client.post(
            "/api/items/",
            {
                "code": "DESC-0",
                "name": "Descuento vacío",
                "kind": "discount",
                "unit": "descuento",
                "current_price": "0.00",
            },
            format="json",
        )
        self.assertEqual(bad_disc.status_code, 400)

        disc = self.client.post(
            "/api/items/",
            {
                "code": "desc-prod10",
                "name": "10% OFF en Productos",
                "kind": "discount",
                "unit": "descuento",
                "current_price": "0.00",
                "discount_percent": "10.00",
                "applies_to_kind": "product",
            },
            format="json",
        )
        self.assertEqual(disc.status_code, 201, disc.data)
        self.assertEqual(disc.data["code"], "DESC-PROD10")
        self.assertEqual(disc.data["category"], "discount")
        self.assertEqual(disc.data["discount_percent"], "10.00")
        self.assertEqual(disc.data["applies_to_kind"], "product")
        self.assertEqual(len(self.client.get("/api/items/?kind=discount").data), 1)

    def test_auto_code_and_category_inference(self):
        self.client.force_authenticate(self.admin)
        vac = self.client.post(
            "/api/items/",
            {"name": "Vacuna séxtuple", "category": "vaccine", "current_price": "24000"},
            format="json",
        )
        self.assertEqual(vac.status_code, 201, vac.data)
        self.assertEqual(vac.data["code"], "VAC-001")
        self.assertEqual(vac.data["kind"], "supply")
        self.assertEqual(vac.data["unit"], "dosis")

        lab = self.client.post(
            "/api/items/",
            {"name": "Hemograma completo", "category": "laboratory", "current_price": "22000"},
            format="json",
        )
        self.assertEqual(lab.status_code, 201, lab.data)
        self.assertEqual(lab.data["code"], "LAB-001")
        self.assertEqual(lab.data["kind"], "service")
        self.assertEqual(lab.data["unit"], "estudio")

        food = self.client.post(
            "/api/items/",
            {"name": "Alimento adulto 15kg", "category": "food", "current_price": "58000"},
            format="json",
        )
        self.assertEqual(food.status_code, 201, food.data)
        self.assertEqual(food.data["code"], "ALIM-001")
        self.assertEqual(food.data["kind"], "product")
        self.assertEqual(food.data["unit"], "bolsa")

    def test_bulk_import_single_rubro_and_price_update(self):
        csv_pharmacy = (
            "Producto;Presentacion;Precio\n"
            "Amoxicilina 250mg;caja;$ 14.500,50\n"
            "Meloxicam gotas;frasco;12.800\n"
        ).encode("utf-8")

        self.client.force_authenticate(self.reception)
        denied = self.client.post(
            "/api/items/import/",
            {"action": "inspect", "file": SimpleUploadedFile("farmacia.csv", csv_pharmacy)},
            format="multipart",
        )
        self.assertEqual(denied.status_code, 403)

        self.client.force_authenticate(self.admin)
        inspected = self.client.post(
            "/api/items/import/",
            {"action": "inspect", "file": SimpleUploadedFile("farmacia.csv", csv_pharmacy)},
            format="multipart",
        )
        self.assertEqual(inspected.status_code, 200, inspected.data)
        self.assertEqual(inspected.data["rows"], 2)

        mapping = json.dumps({"nombre": "Producto", "unidad": "Presentacion", "precio": "Precio"})
        preview = self.client.post(
            "/api/items/import/",
            {
                "action": "preview",
                "file": SimpleUploadedFile("farmacia.csv", csv_pharmacy),
                "mapping": mapping,
                "default_category": "pharmacy",
            },
            format="multipart",
        )
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(preview.data["created"], 2)
        self.assertEqual(preview.data["errors"], [])
        self.assertTrue(preview.data["proof"])

        applied = self.client.post(
            "/api/items/import/",
            {
                "action": "apply",
                "file": SimpleUploadedFile("farmacia.csv", csv_pharmacy),
                "mapping": mapping,
                "default_category": "pharmacy",
                "proof": preview.data["proof"],
            },
            format="multipart",
        )
        self.assertEqual(applied.status_code, 201, applied.data)
        amox = Item.objects.get(clinic=self.clinic, name="Amoxicilina 250mg")
        melo = Item.objects.get(clinic=self.clinic, name="Meloxicam gotas")
        self.assertEqual(amox.category, "pharmacy")
        self.assertEqual(amox.code, "FARM-001")
        self.assertEqual(amox.current_price, Decimal("14500.50"))
        self.assertEqual(melo.current_price, Decimal("12800.00"))

        # Re-upload with price update enabled updates Amoxicilina and leaves Meloxicam unchanged
        csv_updated = (
            "Producto;Presentacion;Precio\n"
            "Amoxicilina 250mg;caja;$ 16.000\n"
            "Meloxicam gotas;frasco;12800.00\n"
            "Cefalexina 500mg;caja;18500\n"
        ).encode("utf-8")
        preview2 = self.client.post(
            "/api/items/import/",
            {
                "action": "preview",
                "file": SimpleUploadedFile("farmacia2.csv", csv_updated),
                "mapping": mapping,
                "default_category": "pharmacy",
                "update_existing": "true",
            },
            format="multipart",
        )
        self.assertEqual(preview2.status_code, 200, preview2.data)
        self.assertEqual(preview2.data["created"], 1)
        self.assertEqual(preview2.data["updated"], 1)
        self.assertEqual(preview2.data["unchanged"], 1)
        applied2 = self.client.post(
            "/api/items/import/",
            {
                "action": "apply",
                "file": SimpleUploadedFile("farmacia2.csv", csv_updated),
                "mapping": mapping,
                "default_category": "pharmacy",
                "update_existing": "true",
                "proof": preview2.data["proof"],
            },
            format="multipart",
        )
        self.assertEqual(applied2.status_code, 201, applied2.data)
        amox.refresh_from_db()
        self.assertEqual(amox.current_price, Decimal("16000.00"))
        self.assertEqual(Item.objects.filter(clinic=self.clinic).count(), 3)
