from rest_framework.test import APITestCase

from accounts.models import User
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
        self.assertEqual(disc.data["discount_percent"], "10.00")
        self.assertEqual(disc.data["applies_to_kind"], "product")
        self.assertEqual(len(self.client.get("/api/items/?kind=discount").data), 1)
