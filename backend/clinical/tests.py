from datetime import date, datetime, time
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from accounts.models import User, Veterinarian
from appointments.models import Appointment, Room
from billing.models import ServiceOrder
from clinics.models import Branch, Clinic
from patients.models import Owner, Pet, Species
from .models import ClinicalNote, Encounter


class ClinicalHistoryApiTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(name="Clínica Central")
        self.branch = Branch.objects.create(
            clinic=self.clinic, name="Principal", address="Av. Callao 400", phone="1155507000"
        )
        self.admin = User.objects.create_user(
            "admin@hc.example", clinic=self.clinic, role=User.Role.ADMIN, full_name="Admin"
        )
        self.reception = User.objects.create_user(
            "recep@hc.example", clinic=self.clinic, role=User.Role.RECEPTIONIST, full_name="Camila"
        )
        self.vet_user = User.objects.create_user(
            "valeria@hc.example",
            clinic=self.clinic,
            role=User.Role.VETERINARIAN,
            full_name="Dra. Valeria Gómez",
        )
        self.vet = Veterinarian.objects.create(
            clinic=self.clinic,
            user=self.vet_user,
            license="MN-501",
            jurisdiction="CABA",
            specialty="Clínica médica",
        )
        self.room = Room.objects.create(
            clinic=self.clinic, branch=self.branch, name="Consultorio 1", kind="consultation"
        )
        species = Species.objects.create(clinic=self.clinic, name="Perro")
        self.owner = Owner.objects.create(clinic=self.clinic, full_name="Lucía", phone="1155501084")
        self.pet = Pet.objects.create(
            clinic=self.clinic,
            owner=self.owner,
            species=species,
            name="Milo",
            record_number="HC-1",
            birth_date=date(2022, 6, 1),
            reference_weight_kg=Decimal("17.50"),
        )
        self.client.force_authenticate(self.vet_user)

    def test_spontaneous_encounter_draft_sign_amend_and_permissions(self):
        # Receptionist cannot open encounters or record notes, CAN read.
        self.client.force_authenticate(self.reception)
        self.assertEqual(
            self.client.post(
                "/api/encounters/", {"pet_id": str(self.pet.id), "room_id": str(self.room.id)}, format="json"
            ).status_code,
            403,
        )
        self.assertEqual(self.client.get(f"/api/encounters/?pet_id={self.pet.id}").status_code, 200)

        # Vet opens spontaneous walk-in encounter with draft note (A04: no appointment, 1 ServiceOrder).
        self.client.force_authenticate(self.vet_user)
        opened = self.client.post(
            "/api/encounters/",
            {
                "pet_id": str(self.pet.id),
                "room_id": str(self.room.id),
                "note": {
                    "weight_kg": "18.20",
                    "temperature_c": "38.6",
                    "reason": "Control anual y prurito leve",
                    "history": "Comiendo bien, leve rascado ventral.",
                    "sign": False,
                },
            },
            format="json",
        )
        self.assertEqual(opened.status_code, 201, opened.data)
        enc_id = opened.data["id"]
        self.assertEqual(opened.data["status"], "open")
        self.assertIsNone(opened.data["appointment_id"])
        self.assertEqual(ServiceOrder.objects.filter(encounter_id=enc_id).count(), 1)
        self.assertIsNone(opened.data["latest_note"]["signed_at"])

        # Cannot close encounter while note is unsigned draft.
        self.assertEqual(self.client.post(f"/api/encounters/{enc_id}/close/").status_code, 400)

        # Update draft in-place and sign + close.
        signed = self.client.post(
            f"/api/encounters/{enc_id}/notes/",
            {
                "weight_kg": "18.40",
                "temperature_c": "38.5",
                "reason": "Control anual y prurito leve",
                "history": "Comiendo bien, leve rascado ventral hace 4 días.",
                "general_exam": "Mucosas rosadas, hidratado, auscultación normal.",
                "specific_exam": "Eritema leve en abdomen ventral.",
                "presumptive_diagnosis": "Dermatitis alérgica estacional",
                "treatment": "Baño con clorhexidina semanal y control en 15 días.",
                "sign": True,
                "close_encounter": True,
            },
            format="json",
        )
        self.assertEqual(signed.status_code, 201, signed.data)
        self.assertEqual(signed.data["status"], "closed")
        self.assertEqual(len(signed.data["notes"]), 1)
        self.assertIsNotNone(signed.data["latest_note"]["signed_at"])
        self.pet.refresh_from_db()
        self.assertEqual(self.pet.reference_weight_kg, Decimal("18.40"))

        # Amending signed note requires amendment_reason and preserves v1 (A05).
        self.assertEqual(
            self.client.post(
                f"/api/encounters/{enc_id}/notes/",
                {"weight_kg": "18.60", "reason": "Control anual", "sign": True},
                format="json",
            ).status_code,
            400,
        )
        amended = self.client.post(
            f"/api/encounters/{enc_id}/notes/",
            {
                "weight_kg": "18.60",
                "temperature_c": "38.5",
                "reason": "Control anual y prurito leve",
                "presumptive_diagnosis": "Dermatitis alérgica estacional",
                "treatment": "Baño con clorhexidina semanal y control en 15 días.",
                "amendment_reason": "Corrección de lectura de balanza digital",
                "sign": True,
            },
            format="json",
        )
        self.assertEqual(amended.status_code, 201, amended.data)
        self.assertEqual(len(amended.data["notes"]), 2)
        self.assertEqual(amended.data["latest_note"]["version"], 2)
        self.assertEqual(amended.data["notes"][1]["version"], 1)
        self.assertEqual(ClinicalNote.objects.filter(encounter_id=enc_id).count(), 2)
        self.pet.refresh_from_db()
        self.assertEqual(self.pet.reference_weight_kg, Decimal("18.60"))

    def test_encounter_from_appointment_prevents_double_open_and_cancelled(self):
        tz = ZoneInfo(self.clinic.timezone)
        today = timezone.now().astimezone(tz).date()
        appt = Appointment.objects.create(
            clinic=self.clinic,
            pet=self.pet,
            owner=self.owner,
            veterinarian=self.vet,
            room=self.room,
            starts_at=datetime.combine(today, time(10, 0), tzinfo=tz),
            ends_at=datetime.combine(today, time(10, 30), tzinfo=tz),
            status="confirmed",
            reason="Control",
            created_by=self.reception,
        )

        first = self.client.post(
            "/api/encounters/",
            {
                "appointment_id": str(appt.id),
                "note": {"reason": "Control", "sign": True, "close_encounter": True},
            },
            format="json",
        )
        self.assertEqual(first.status_code, 201, first.data)
        appt.refresh_from_db()
        self.assertEqual(appt.status, "attended")

        # Second open for the same appointment rejected (A06).
        second = self.client.post(
            "/api/encounters/", {"appointment_id": str(appt.id)}, format="json"
        )
        self.assertEqual(second.status_code, 400)
        self.assertEqual(Encounter.objects.filter(appointment=appt).count(), 1)

        # Cancelled appointment cannot open an encounter.
        cancelled = Appointment.objects.create(
            clinic=self.clinic,
            pet=self.pet,
            owner=self.owner,
            veterinarian=self.vet,
            room=self.room,
            starts_at=datetime.combine(today, time(11, 0), tzinfo=tz),
            ends_at=datetime.combine(today, time(11, 30), tzinfo=tz),
            status="cancelled",
            reason="Cancelado",
            created_by=self.reception,
        )
        self.assertEqual(
            self.client.post(
                "/api/encounters/", {"appointment_id": str(cancelled.id)}, format="json"
            ).status_code,
            400,
        )
        self.assertEqual(APIClient().get("/api/encounters/").status_code, 401)
