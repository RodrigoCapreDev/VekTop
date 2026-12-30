from datetime import time, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from accounts.models import User, Veterinarian
from appointments.models import Appointment, Room, Shift
from clinics.models import Branch, Clinic
from patients.models import Owner, Pet, Species
from .models import Surgery, SurgeryType


class SurgeryApiTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(name="Clínica Quirúrgica")
        self.branch = Branch.objects.create(
            clinic=self.clinic, name="Principal", address="Av. Santa Fe 100", phone="1155501111"
        )
        self.admin = User.objects.create_user(
            "admin@qx.example", clinic=self.clinic, role=User.Role.ADMIN, full_name="Admin"
        )
        self.reception = User.objects.create_user(
            "recep@qx.example", clinic=self.clinic, role=User.Role.RECEPTIONIST, full_name="Camila"
        )
        self.surgeon_user = User.objects.create_user(
            "tomas@qx.example",
            clinic=self.clinic,
            role=User.Role.VETERINARIAN,
            full_name="Tomás Alarcón",
        )
        self.surgeon = Veterinarian.objects.create(
            clinic=self.clinic,
            user=self.surgeon_user,
            license="MN-201",
            jurisdiction="CABA",
            specialty="Cirugía",
        )
        self.consult_room = Room.objects.create(
            clinic=self.clinic, branch=self.branch, name="Consultorio 1", kind="consultation"
        )
        self.surgery_room = Room.objects.create(
            clinic=self.clinic, branch=self.branch, name="Quirófano 1", kind="surgery"
        )
        self.today = timezone.now().astimezone(ZoneInfo(self.clinic.timezone)).date()
        self.saturday = self.today + timedelta(days=(6 - self.today.isoweekday()) % 7)
        Shift.objects.create(
            clinic=self.clinic,
            veterinarian=self.surgeon,
            room=self.surgery_room,
            weekday=6,
            start_local=time(9, 0),
            end_local=time(13, 0),
            valid_from=self.today,
            slot_minutes=60,
        )
        Shift.objects.create(
            clinic=self.clinic,
            veterinarian=self.surgeon,
            room=self.consult_room,
            weekday=6,
            start_local=time(14, 0),
            end_local=time(18, 0),
            valid_from=self.today,
        )
        species = Species.objects.create(clinic=self.clinic, name="Perro")
        owner = Owner.objects.create(clinic=self.clinic, full_name="Lucía", phone="1155502222")
        self.pet = Pet.objects.create(
            clinic=self.clinic, owner=owner, species=species, name="Milo", record_number="HC-1"
        )
        self.surgery_type = SurgeryType.objects.create(
            clinic=self.clinic, code="EST", name="Esterilización"
        )
        self.client.force_authenticate(self.admin)

    def test_surgery_types_crud_and_archive_guard(self):
        self.client.force_authenticate(self.reception)
        self.assertEqual(len(self.client.get("/api/surgery-types/").data), 1)
        self.assertEqual(
            self.client.post("/api/surgery-types/", {"code": "TRAU", "name": "Trauma"}).status_code,
            403,
        )

        self.client.force_authenticate(self.admin)
        created = self.client.post(
            "/api/surgery-types/", {"code": "trau", "name": "Traumatología"}, format="json"
        )
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data["code"], "TRAU")
        self.assertEqual(
            self.client.post(
                "/api/surgery-types/", {"code": "TRAU", "name": "Dup"}, format="json"
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.delete(f"/api/surgery-types/{created.data['id']}/").status_code, 204
        )
        self.assertEqual(len(self.client.get("/api/surgery-types/").data), 1)

    def test_surgery_lifecycle_preop_gate_and_room_kind(self):
        # Rejects consultation room (must be kind == surgery).
        wrong_room = self.client.post(
            "/api/surgeries/",
            {
                "pet_id": str(self.pet.id),
                "surgery_type_id": str(self.surgery_type.id),
                "veterinarian_id": str(self.surgeon.id),
                "room_id": str(self.consult_room.id),
                "day": self.saturday.isoformat(),
                "start_local": "14:00",
                "end_local": "15:00",
            },
            format="json",
        )
        self.assertEqual(wrong_room.status_code, 400)
        self.assertFalse(Appointment.objects.filter(clinic=self.clinic).exists())

        # Schedules surgery + appointment atomically in surgery room.
        self.client.force_authenticate(self.reception)
        created = self.client.post(
            "/api/surgeries/",
            {
                "pet_id": str(self.pet.id),
                "surgery_type_id": str(self.surgery_type.id),
                "veterinarian_id": str(self.surgeon.id),
                "room_id": str(self.surgery_room.id),
                "day": self.saturday.isoformat(),
                "start_local": "09:00",
                "end_local": "10:00",
                "instructions": "Ayuno de 12 horas",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)
        surgery_id = created.data["id"]
        self.assertEqual(created.data["veterinarian_specialty"], "Cirugía")
        self.assertIsNone(created.data["latest_preop"])

        # Cannot archive SurgeryType while active surgery exists.
        self.client.force_authenticate(self.admin)
        self.assertEqual(
            self.client.delete(f"/api/surgery-types/{self.surgery_type.id}/").status_code, 400
        )

        # Cannot start without pre-op fit and confirmation.
        self.assertEqual(
            self.client.patch(
                f"/api/surgeries/{surgery_id}/", {"status": "in_progress"}, format="json"
            ).status_code,
            400,
        )

        # Receptionist cannot record pre-op; surgeon records pending then fit (append-only).
        self.client.force_authenticate(self.reception)
        self.assertEqual(
            self.client.post(
                f"/api/surgeries/{surgery_id}/preops/",
                {"result": "fit", "findings": "No permitido"},
                format="json",
            ).status_code,
            403,
        )
        self.client.force_authenticate(self.surgeon_user)
        self.assertEqual(
            self.client.post(
                f"/api/surgeries/{surgery_id}/preops/",
                {"result": "pending", "findings": "Falta análisis de sangre"},
                format="json",
            ).status_code,
            201,
        )
        self.assertEqual(
            self.client.post(
                f"/api/surgeries/{surgery_id}/preops/",
                {"result": "fit", "findings": "Laboratorio y ECG normales"},
                format="json",
            ).status_code,
            201,
        )

        # Still needs operational confirmation before starting.
        self.assertEqual(
            self.client.patch(
                f"/api/surgeries/{surgery_id}/", {"status": "in_progress"}, format="json"
            ).status_code,
            400,
        )

        # Reception confirms -> surgeon starts -> completes.
        self.client.force_authenticate(self.reception)
        confirmed = self.client.patch(
            f"/api/surgeries/{surgery_id}/", {"confirm": True}, format="json"
        )
        self.assertEqual(confirmed.status_code, 200, confirmed.data)
        self.assertIsNotNone(confirmed.data["confirmed_at"])
        self.assertEqual(len(confirmed.data["preops"]), 2)
        self.assertEqual(confirmed.data["latest_preop"]["result"], "fit")

        self.client.force_authenticate(self.surgeon_user)
        started = self.client.patch(
            f"/api/surgeries/{surgery_id}/", {"status": "in_progress"}, format="json"
        )
        self.assertEqual(started.status_code, 200, started.data)
        self.assertEqual(started.data["appointment_status"], "waiting")

        finished = self.client.patch(
            f"/api/surgeries/{surgery_id}/", {"status": "completed"}, format="json"
        )
        self.assertEqual(finished.status_code, 200, finished.data)
        self.assertEqual(finished.data["appointment_status"], "attended")

        # Cancel path frees slot for another surgery.
        self.client.force_authenticate(self.admin)
        second = self.client.post(
            "/api/surgeries/",
            {
                "pet_id": str(self.pet.id),
                "surgery_type_id": str(self.surgery_type.id),
                "veterinarian_id": str(self.surgeon.id),
                "room_id": str(self.surgery_room.id),
                "day": self.saturday.isoformat(),
                "start_local": "10:00",
                "end_local": "11:00",
            },
            format="json",
        )
        self.assertEqual(second.status_code, 201, second.data)
        self.assertEqual(
            self.client.patch(
                f"/api/surgeries/{second.data['id']}/", {"status": "cancelled"}, format="json"
            ).status_code,
            200,
        )
        self.assertEqual(
            Surgery.objects.get(pk=second.data["id"]).appointment.status, "cancelled"
        )
        self.assertEqual(APIClient().get("/api/surgeries/").status_code, 401)
