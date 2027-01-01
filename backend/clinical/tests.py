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

    def test_queue_day_filters_history_but_keeps_unfinished_encounters(self):
        def add(day, hour, status):
            opened = datetime(2026, 5, day, hour, tzinfo=ZoneInfo(self.clinic.timezone))
            return Encounter.objects.create(
                clinic=self.clinic, owner=self.owner, pet=self.pet, veterinarian=self.vet,
                room=self.room, opened_at=opened, kind="consultation", status=status,
                closed_at=opened if status == "closed" else None,
            )
        add(5, 23, "closed")
        previous = add(5, 22, "open")
        morning = add(6, 0, "closed")
        evening = add(6, 23, "closed")
        add(7, 0, "closed")
        url = "/api/encounters/?kind=consultation"
        rows = self.client.get(url + "&queue_day=2026-05-06")
        self.assertEqual({r["id"] for r in rows.data}, {str(e.pk) for e in (previous, morning, evening)})
        self.assertEqual(len(self.client.get(url).data), 5)
        self.assertEqual(self.client.get(url + "&queue_day=bad").status_code, 400)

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

    def test_consultation_comanda_lines_sync_handover_and_closed_guard(self):
        from catalog.models import Item

        item_consult = Item.objects.create(
            clinic=self.clinic,
            code="CONS-CLIN",
            name="Consulta clínica general",
            kind="service",
            unit="consulta",
            current_price=Decimal("18000.00"),
        )
        item_vax = Item.objects.create(
            clinic=self.clinic,
            code="VAC-SEXT",
            name="Vacuna séxtuple",
            kind="product",
            unit="dosis",
            current_price=Decimal("22000.00"),
        )
        item_disc = Item.objects.create(
            clinic=self.clinic,
            code="DESC-10",
            name="10% OFF",
            kind="discount",
            unit="descuento",
            current_price=Decimal("0.00"),
            discount_percent=Decimal("10.00"),
        )

        # Vet creates a draft consultation with 2 items for the comanda
        draft = self.client.post(
            "/api/encounters/",
            {
                "pet_id": str(self.pet.id),
                "room_id": str(self.room.id),
                "kind": "consultation",
                "note": {
                    "reason": "Vacunación anual",
                    "sign": False,
                    "close_encounter": False,
                },
                "order_lines": [
                    {"item_id": str(item_consult.id), "quantity": "1"},
                    {"item_id": str(item_vax.id), "quantity": "1"},
                ],
            },
            format="json",
        )
        self.assertEqual(draft.status_code, 201, draft.data)
        enc_id = draft.data["id"]
        order_id = draft.data["order_id"]
        self.assertIsNotNone(order_id)
        self.assertEqual(draft.data["order_status"], "open")
        self.assertEqual(len(draft.data["order_lines"]), 2)
        self.assertEqual(draft.data["order_total"], "40000.00")

        # Discounts cannot be added from clinical consultation form
        bad_disc = self.client.post(
            f"/api/encounters/{enc_id}/notes/",
            {
                "reason": "Vacunación anual",
                "sign": False,
                "order_lines": [{"item_id": str(item_disc.id), "quantity": "1"}],
            },
            format="json",
        )
        self.assertEqual(bad_disc.status_code, 400)

        # Vet updates quantity on vaccine to 2, signs & closes consultation -> comanda ready for billing
        vax_line_id = next(
            line["id"] for line in draft.data["order_lines"] if line["item_id"] == str(item_vax.id)
        )
        consult_line_id = next(
            line["id"] for line in draft.data["order_lines"] if line["item_id"] == str(item_consult.id)
        )
        closed = self.client.post(
            f"/api/encounters/{enc_id}/notes/",
            {
                "reason": "Vacunación anual completa",
                "treatment": "Control en 12 meses.",
                "sign": True,
                "close_encounter": True,
                "order_lines": [
                    {"id": consult_line_id, "item_id": str(item_consult.id), "quantity": "1"},
                    {"id": vax_line_id, "item_id": str(item_vax.id), "quantity": "2"},
                ],
            },
            format="json",
        )
        self.assertEqual(closed.status_code, 201, closed.data)
        self.assertEqual(closed.data["status"], "closed")
        self.assertEqual(closed.data["order_status"], "open")
        self.assertEqual(closed.data["order_total"], "62000.00")

        # Reception sees the open comanda with encounter_status='closed' and can bill it
        self.client.force_authenticate(self.reception)
        open_orders = self.client.get("/api/orders/?status=open").data
        found_order = next(o for o in open_orders if o["id"] == order_id)
        self.assertEqual(found_order["encounter_status"], "closed")
        self.assertEqual(found_order["total"], "62000.00")

        checkout = self.client.post(
            f"/api/orders/{order_id}/checkout/",
            {"close": True, "payments": [{"method": "Efectivo", "amount": "62000.00"}]},
            format="json",
        )
        self.assertEqual(checkout.status_code, 200, checkout.data)
        self.assertEqual(checkout.data["status"], "closed")

        # Vet can still sign a v2 clinical amendment WITHOUT touching closed comanda
        self.client.force_authenticate(self.vet_user)
        amend_ok = self.client.post(
            f"/api/encounters/{enc_id}/notes/",
            {
                "reason": "Vacunación anual completa",
                "treatment": "Control en 12 meses. Lote vacuna #42.",
                "amendment_reason": "Agregar lote de vacuna",
                "sign": True,
            },
            format="json",
        )
        self.assertEqual(amend_ok.status_code, 201, amend_ok.data)
        self.assertEqual(amend_ok.data["order_status"], "closed")

        # Trying to modify order_lines after billing closed the comanda is rejected
        amend_bad = self.client.post(
            f"/api/encounters/{enc_id}/notes/",
            {
                "reason": "Vacunación anual completa",
                "amendment_reason": "Intento cambiar comanda cerrada",
                "sign": True,
                "order_lines": [{"item_id": str(item_consult.id), "quantity": "1"}],
            },
            format="json",
        )
        self.assertEqual(amend_bad.status_code, 400)
