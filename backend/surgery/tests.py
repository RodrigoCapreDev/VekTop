from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from accounts.models import User, Veterinarian
from appointments.models import Appointment, Room, Shift
from clinical.models import Encounter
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
            clinic=self.clinic,
            owner=owner,
            species=species,
            name="Milo",
            record_number="HC-1",
            birth_date=date(self.saturday.year - 4, self.saturday.month, min(self.saturday.day, 28)),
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

    def test_surgery_full_workflow_estimates_deposits_preop_and_signed_report(self):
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
        self.assertEqual(created.data["age_at_surgery"], "4 años")
        self.assertFalse(created.data["readiness"]["ready_to_start"])

        # Cannot archive SurgeryType while active surgery exists.
        self.client.force_authenticate(self.admin)
        self.assertEqual(
            self.client.delete(f"/api/surgery-types/{self.surgery_type.id}/").status_code, 400
        )

        # Cannot record deposit without an accepted estimate.
        self.client.force_authenticate(self.reception)
        self.assertEqual(
            self.client.post(
                f"/api/surgeries/{surgery_id}/deposits/",
                {"amount": "30000.00", "method": "Transferencia"},
                format="json",
            ).status_code,
            400,
        )

        # Create issued estimate -> accept -> record partial then full deposit.
        est = self.client.post(
            f"/api/surgeries/{surgery_id}/estimates/",
            {
                "status": "issued",
                "deposit_required": "30000.00",
                "lines": [{"description": "Esterilización", "quantity": "1", "unit_price": "95000.00"}],
            },
            format="json",
        )
        self.assertEqual(est.status_code, 201, est.data)
        self.assertEqual(est.data["total"], "95000.00")

        acc = self.client.patch(
            f"/api/surgeries/{surgery_id}/estimates/{est.data['id']}/",
            {"status": "accepted"},
            format="json",
        )
        self.assertEqual(acc.status_code, 200, acc.data)

        dep = self.client.post(
            f"/api/surgeries/{surgery_id}/deposits/",
            {"amount": "30000.00", "method": "Transferencia", "reference": "TRF-1"},
            format="json",
        )
        self.assertEqual(dep.status_code, 201, dep.data)

        # Confirm operationally, but still blocked because PreOp is not fit (A07).
        self.assertEqual(
            self.client.patch(f"/api/surgeries/{surgery_id}/", {"confirm": True}, format="json").status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/surgeries/{surgery_id}/", {"status": "in_progress"}, format="json"
            ).status_code,
            400,
        )

        # Surgeon records pending then fit PreOp -> now ready to start!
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

        started = self.client.patch(
            f"/api/surgeries/{surgery_id}/", {"status": "in_progress"}, format="json"
        )
        self.assertEqual(started.status_code, 200, started.data)
        self.assertTrue(started.data["readiness"]["ready_to_start"])
        self.assertEqual(started.data["appointment_status"], "waiting")
        self.assertEqual(Encounter.objects.filter(clinic=self.clinic, kind="surgery").count(), 1)

        # Cannot finish without a signed SurgeryReport.
        self.assertEqual(
            self.client.patch(
                f"/api/surgeries/{surgery_id}/", {"status": "completed"}, format="json"
            ).status_code,
            400,
        )

        # Sign SurgeryReport v1 -> finish -> sign amendment v2 (requires reason).
        tz = ZoneInfo(self.clinic.timezone)
        r_start = datetime.combine(self.saturday, time(9, 5), tzinfo=tz).isoformat()
        r_end = datetime.combine(self.saturday, time(9, 50), tzinfo=tz).isoformat()
        rep1 = self.client.post(
            f"/api/surgeries/{surgery_id}/reports/",
            {
                "started_at": r_start,
                "ended_at": r_end,
                "outcome": "Cirugía exitosa sin complicaciones",
                "complications": "Ninguna",
                "aftercare": "Collar isabelino 10 días",
            },
            format="json",
        )
        self.assertEqual(rep1.status_code, 201, rep1.data)
        self.assertEqual(rep1.data["version"], 1)

        finished = self.client.patch(
            f"/api/surgeries/{surgery_id}/", {"status": "completed"}, format="json"
        )
        self.assertEqual(finished.status_code, 200, finished.data)
        self.assertEqual(finished.data["appointment_status"], "attended")
        self.assertEqual(Encounter.objects.get(clinic=self.clinic).status, "closed")

        # Second version without amendment_reason fails; with reason succeeds and keeps v1.
        self.assertEqual(
            self.client.post(
                f"/api/surgeries/{surgery_id}/reports/",
                {"started_at": r_start, "ended_at": r_end, "outcome": "Corrección"},
                format="json",
            ).status_code,
            400,
        )
        rep2 = self.client.post(
            f"/api/surgeries/{surgery_id}/reports/",
            {
                "started_at": r_start,
                "ended_at": r_end,
                "outcome": "Cirugía exitosa; se agrega control de sutura a los 7 días",
                "amendment_reason": "Aclaración de fecha de retiro de puntos",
            },
            format="json",
        )
        self.assertEqual(rep2.status_code, 201, rep2.data)
        self.assertEqual(rep2.data["version"], 2)

        # Cancel path frees slot.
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
