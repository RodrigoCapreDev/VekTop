from datetime import date, timedelta

from django.core.management import call_command
from django.utils.timezone import now
from rest_framework.test import APIClient, APITestCase

from accounts.models import User, Veterinarian
from appointments.models import Appointment, Reminder, Room, Shift
from clinics.models import Branch, Clinic
from surgery.models import Surgery, SurgeryType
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
        owner1 = Owner.objects.create(clinic=self.clinic, full_name="Lucía Gómez", phone="1155551111", email="lucia@example.com")
        owner2 = Owner.objects.create(clinic=self.clinic, full_name="Carlos Díaz", phone="1155552222")
        owner3 = Owner.objects.create(clinic=self.clinic, full_name="Mostrador Solo", phone="1155553333")
        Pet.objects.create(clinic=self.clinic, owner=owner1, record_number="1", name="Toby", species=canino, sex="male")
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

        self.assertEqual(self.client.get("/api/patients/?page=1&sex=male&species=dog").data["count"], 1)
        self.assertEqual(self.client.get("/api/patients/?page=1&sex=male&species=cat").data["count"], 0)
        self.assertEqual(self.client.get("/api/clients/?page=1&has_email=1").data["count"], 1)
        self.assertEqual(self.client.get("/api/clients/?page=1&has_email=0&has_pets=1").data["count"], 1)

        combined = self.client.get("/api/patients/?page=1&page_size=1&species=dog&species=cat&sex=male&sex=female")
        self.assertEqual(combined.data["count"], 1)
        self.assertEqual(combined.data["results"][0]["name"], "Toby")

        # has_pets and pet-name search on clients.
        self.assertEqual(self.client.get("/api/clients/?page=1&has_pets=1").data["count"], 2)
        self.assertEqual(self.client.get("/api/clients/?page=1&has_pets=0").data["count"], 1)
        by_pet = self.client.get("/api/clients/?q=michi&limit=5").data
        self.assertEqual(len(by_pet), 1)
        self.assertEqual(by_pet[0]["id"], str(owner1.pk))

    def test_mark_deceased_cancels_future_appointments_reminders_and_blocks_new(self):
        branch = Branch.objects.create(clinic=self.clinic, name="Central")
        room = Room.objects.create(clinic=self.clinic, branch=branch, name="C1", kind="consultation")
        surg_room = Room.objects.create(clinic=self.clinic, branch=branch, name="Q1", kind="surgery")
        vet_user = User.objects.create_user(
            "vet@a.test", clinic=self.clinic, role="veterinarian", full_name="Dra. Vet"
        )
        vet = Veterinarian.objects.create(
            clinic=self.clinic, user=vet_user, license="MP-1", jurisdiction="CABA"
        )
        target_day = (now() + timedelta(days=3)).date()
        Shift.objects.create(
            clinic=self.clinic,
            veterinarian=vet,
            room=room,
            weekday=target_day.isoweekday(),
            start_local="09:00",
            end_local="18:00",
            slot_minutes=30,
            valid_from=target_day - timedelta(days=7),
        )
        Shift.objects.create(
            clinic=self.clinic,
            veterinarian=vet,
            room=surg_room,
            weekday=target_day.isoweekday(),
            start_local="08:00",
            end_local="09:00",
            slot_minutes=60,
            valid_from=target_day - timedelta(days=7),
        )
        species = Species.objects.create(clinic=self.clinic, name="Perro")
        owner = Owner.objects.create(
            clinic=self.clinic,
            full_name="Ana Tutora",
            phone="1155551234",
            email="ana@clinicanorte.com.ar",
        )
        pet = Pet.objects.create(
            clinic=self.clinic,
            owner=owner,
            record_number="HC-50",
            name="Rocco",
            species=species,
            birth_date=date(2015, 5, 10),
        )
        appt = Appointment.objects.create(
            clinic=self.clinic,
            pet=pet,
            owner=owner,
            veterinarian=vet,
            room=surg_room,
            starts_at=now() + timedelta(days=2),
            ends_at=now() + timedelta(days=2, hours=1),
            status="confirmed",
            reason="Cirugía",
            created_by=self.user,
        )
        stype = SurgeryType.objects.create(clinic=self.clinic, code="EST", name="Esterilización")
        surgery = Surgery.objects.create(clinic=self.clinic, appointment=appt, surgery_type=stype)
        reminder = Reminder.objects.create(
            clinic=self.clinic,
            appointment=appt,
            channel="email",
            scheduled_at=now() + timedelta(days=1),
            target_start=appt.starts_at,
            status="pending",
        )

        # Validation: cannot set deceased before birth_date or in the future.
        self.assertEqual(
            self.client.post(f"/api/patients/{pet.pk}/deceased/", {"deceased_on": "2010-01-01"}).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(f"/api/patients/{pet.pk}/deceased/", {"deceased_on": "2999-01-01"}).status_code,
            400,
        )

        # Mark deceased today -> cancels future appointment, planned surgery, and pending reminder.
        today_str = now().date().isoformat()
        res = self.client.post(f"/api/patients/{pet.pk}/deceased/", {"deceased_on": today_str})
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["deceased_on"], today_str)
        self.assertFalse(res.data["active"])
        self.assertEqual(res.data["cancelled_appointments"], 1)
        self.assertEqual(res.data["cancelled_reminders"], 1)

        appt.refresh_from_db()
        surgery.refresh_from_db()
        reminder.refresh_from_db()
        self.assertEqual(appt.status, "cancelled")
        self.assertEqual(surgery.status, "cancelled")
        self.assertEqual(reminder.status, "cancelled")

        # Excluded from default active list, visible in status=deceased, include_deceased=1, and detail.
        self.assertEqual(self.client.get("/api/patients/").data, [])
        self.assertEqual(len(self.client.get("/api/patients/?status=deceased").data), 1)
        self.assertEqual(
            len(self.client.get(f"/api/patients/?owner_id={owner.pk}&include_deceased=1").data), 1
        )
        self.assertEqual(self.client.get(f"/api/patients/{pet.pk}/").status_code, 200)
        self.assertEqual(self.client.get(f"/api/patients/{pet.pk}/vaccinations/").status_code, 200)

        # Blocks new appointments and surgeries with explicit deceased message.
        bad_appt = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(pet.pk),
                "veterinarian_id": str(vet.pk),
                "day": target_day.isoformat(),
                "start_local": "10:00",
                "end_local": "10:30",
                "reason": "Control",
            },
            format="json",
        )
        self.assertEqual(bad_appt.status_code, 400)
        self.assertIn("fallecido", str(bad_appt.data).lower())

        bad_surg = self.client.post(
            "/api/surgeries/",
            {
                "pet_id": str(pet.pk),
                "surgery_type_id": str(stype.pk),
                "veterinarian_id": str(vet.pk),
                "room_id": str(surg_room.pk),
                "day": target_day.isoformat(),
                "start_local": "08:00",
                "end_local": "09:00",
            },
            format="json",
        )
        self.assertEqual(bad_surg.status_code, 400)
        self.assertIn("fallecido", str(bad_surg.data).lower())

        # Restore returns pet to active roster.
        restored = self.client.post(f"/api/patients/{pet.pk}/restore/", {})
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertIsNone(restored.data["deceased_on"])
        self.assertTrue(restored.data["active"])
        self.assertEqual(len(self.client.get("/api/patients/").data), 1)

    def test_backfill_deceased_pets_command(self):
        species = Species.objects.create(clinic=self.clinic, name="Canino")
        owner = Owner.objects.create(clinic=self.clinic, full_name="Carlos", phone="")
        pet = Pet.objects.create(
            clinic=self.clinic,
            owner=owner,
            record_number="1003",
            name="Toby",
            species=species,
            active=False,
            notes="Fallecido: 14/08/2025\nÚltima visita (migración): 14/08/2025\nAlta anterior: 12/01/2015",
        )

        # Dry run makes no changes.
        call_command("backfill_deceased_pets", "--dry-run", f"--clinic-id={self.clinic.pk}")
        pet.refresh_from_db()
        self.assertIsNone(pet.deceased_on)

        # Real run extracts date, preserves remaining notes, and is idempotent.
        call_command("backfill_deceased_pets", f"--clinic-id={self.clinic.pk}")
        pet.refresh_from_db()
        self.assertEqual(pet.deceased_on, date(2025, 8, 14))
        self.assertFalse(pet.active)
        self.assertNotIn("Fallecido:", pet.notes)
        self.assertIn("Alta anterior: 12/01/2015", pet.notes)

        call_command("backfill_deceased_pets", f"--clinic-id={self.clinic.pk}")
        pet.refresh_from_db()
        self.assertEqual(pet.deceased_on, date(2025, 8, 14))
