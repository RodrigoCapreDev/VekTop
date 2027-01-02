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

    def test_pagination_filters_and_no_n_plus_one(self):
        canino = Species.objects.create(clinic=self.clinic, name="Canino")
        felino = Species.objects.create(clinic=self.clinic, name="Felino")
        owner1 = Owner.objects.create(clinic=self.clinic, full_name="Lucía Gómez", phone="1155551111")
        owner2 = Owner.objects.create(clinic=self.clinic, full_name="Carlos Díaz", phone="1155552222")
        owner3 = Owner.objects.create(clinic=self.clinic, full_name="Mostrador Solo", phone="1155553333")
        Pet.objects.create(clinic=self.clinic, owner=owner1, record_number="1", name="Toby", species=canino)
        Pet.objects.create(clinic=self.clinic, owner=owner1, record_number="2", name="Michi", species=felino)
        Pet.objects.create(clinic=self.clinic, owner=owner2, record_number="3", name="Rocco", species=canino)
        Pet.objects.create(clinic=self.clinic, owner=owner2, record_number="4", name="Nube", species=felino)

        # Constant query count for patients list (no N+1 per pet owner).
        with self.assertNumQueries(2):
            paged = self.client.get("/api/patients/?page=1&page_size=2")
        self.assertEqual(paged.status_code, 200)
        self.assertEqual(paged.data["count"], 4)
        self.assertEqual(paged.data["total_pages"], 2)
        self.assertEqual(len(paged.data["results"]), 2)

        # Species filter maps Canino -> dog and Felino -> cat; multi-term q matches pet + owner.
        self.assertEqual(self.client.get("/api/patients/?page=1&species=dog").data["count"], 2)
        self.assertEqual(self.client.get("/api/patients/?page=1&species=cat").data["count"], 2)
        self.assertEqual(len(self.client.get("/api/patients/?limit=2").data), 2)
        self.assertEqual(len(self.client.get(f"/api/patients/?owner_id={owner1.pk}").data), 2)
        self.assertEqual(len(self.client.get("/api/patients/?q=toby gomez&limit=5").data), 1)

        # Paginated clients with include_pets=1 prefetches only the current page's pets.
        with self.assertNumQueries(4):
            clients_page = self.client.get("/api/clients/?page=1&page_size=2&include_pets=1")
        self.assertEqual(clients_page.status_code, 200)
        self.assertEqual(clients_page.data["count"], 3)
        self.assertEqual(len(clients_page.data["results"]), 2)
        self.assertIn("pets", clients_page.data["results"][0])

        # has_pets and pet-name search on clients.
        self.assertEqual(self.client.get("/api/clients/?page=1&has_pets=1").data["count"], 2)
        self.assertEqual(self.client.get("/api/clients/?page=1&has_pets=0").data["count"], 1)
        by_pet = self.client.get("/api/clients/?q=michi&limit=5").data
        self.assertEqual(len(by_pet), 1)
        self.assertEqual(by_pet[0]["id"], str(owner1.pk))
