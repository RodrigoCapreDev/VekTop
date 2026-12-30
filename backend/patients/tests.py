from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from clinics.models import Clinic
from .models import Owner, Pet, Species


class DirectoryTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(name="A")
        self.user = User.objects.create_user(
            "a@example.com", clinic=self.clinic, role="receptionist", full_name="A"
        )
        self.other = Clinic.objects.create(name="B")
        self.foreign = Owner.objects.create(clinic=self.other, full_name="B", phone="123")
        self.client.force_authenticate(self.user)
        self.data = dict(name="Luna", species="Gato", owner=dict(full_name="Ana", phone="123"))

    def test_coat_color(self):
        data = dict(self.data, coat_color="Negro y blanco")
        created = self.client.post("/api/patients/", data, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data["coat_color"], data["coat_color"])
        path = f'/api/patients/{created.data["id"]}/'
        for color in ["Atigrado", ""]:
            response = self.client.patch(path, {"coat_color": color}, format="json")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(self.client.get(path).data["coat_color"], color)

    def test_shared_owner_and_archive(self):
        first = self.client.post("/api/patients/", self.data, format="json")
        self.assertEqual(first.status_code, 201, first.data)
        owner = first.data["owner_id"]
        second = self.client.post("/api/patients/", dict(
            name="Milo", species="Perro", owner_id=owner, breed="Mestizo"
        ), format="json")
        self.assertEqual(second.status_code, 201, second.data)
        self.assertNotEqual(first.data["record_number"], second.data["record_number"])
        path = f'/api/patients/{first.data["id"]}/'
        self.assertEqual(self.client.patch(path, dict(
            owner_id=owner, owner=dict(phone="456"), notes="Control"
        ), format="json").status_code, 200)
        self.assertEqual(self.client.get("/api/patients/").data[1]["owner"]["phone"], "456")
        self.assertEqual(self.client.delete(f"/api/owners/{owner}/").status_code, 400)
        self.assertEqual(self.client.delete(path).status_code, 204)
        self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(Pet.objects.filter(active=False).count(), 1)
        self.assertEqual(len(self.client.get("/api/patients/?q=Milo").data), 1)
        self.assertEqual(len(self.client.get("/api/patients/?q=456").data), 1)
        self.assertEqual(len(self.client.get("/api/owners/?q=Ana").data), 1)
        self.assertEqual(self.client.get("/api/clients/").data[0]["pets_count"], 1)

        # Standalone client (e.g. farmacia / mostrador sin mascotas)
        standalone = self.client.post(
            "/api/clients/",
            {"full_name": "Roberto Mostrador", "phone": "1155508888", "document": "29111222"},
            format="json",
        )
        self.assertEqual(standalone.status_code, 201, standalone.data)
        self.assertEqual(standalone.data["pets_count"], 0)
        self.assertEqual(self.client.delete(f"/api/clients/{standalone.data['id']}/").status_code, 204)

    def test_isolation(self):
        pet = Pet.objects.create(clinic=self.other, owner=self.foreign, record_number="HC-1",
                                 name="Sol", species=Species.objects.create(clinic=self.other, name="Gato"))
        for resource, obj in [("owners", self.foreign), ("patients", pet)]:
            path = f"/api/{resource}/"
            self.assertEqual(self.client.get(path).data, [])
            self.assertEqual(self.client.patch(path + str(obj.id) + "/", {}).status_code, 404)
        response = self.client.post("/api/patients/", dict(
            name="Milo", species="Perro", owner_id=str(self.foreign.id)
        ), format="json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(APIClient().get("/api/patients/").status_code, 401)

    def test_atomic_and_validated(self):
        Species.objects.create(name="Gato", clinic=self.clinic, active=False)
        for data in [self.data, dict(self.data, birth_date="2999-01-01"), dict(self.data, reference_weight_kg=-1)]:
            self.assertEqual(self.client.post("/api/patients/", data, format="json").status_code, 400)
        self.assertFalse(Owner.objects.filter(clinic=self.clinic).exists())
