from io import StringIO

from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from appointments.models import Appointment, Block, Room, Shift
from billing.models import Allocation, CashSession, OrderLine, Payment, ServiceOrder
from patients.models import Owner, Pet, Vaccination
from surgery.models import Surgery
from clinical.models import ClinicalNote
from catalog.models import Item
from .models import Branch, Clinic
from .management.commands.seed_demo import Command as SeedSanRoque


class LocalDemoTests(TestCase):
    def test_existing_examples_are_reused(self):
        command = SeedSanRoque(stdout=StringIO())
        command.populate()
        before = [model.objects.count() for model in (User, Pet, Appointment, Surgery, Payment)]
        self.assertEqual(command.populate(), [])
        self.assertEqual(before, [model.objects.count() for model in (User, Pet, Appointment, Surgery, Payment)])
        self.assertEqual(Vaccination.objects.get().pet.name, "Milo")


class DemoAgendaTests(TestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(name="Prueba")
        Branch.objects.create(clinic=self.clinic, name="Principal")
        User.objects.create_user("admin@example.invalid", clinic=self.clinic, role="admin")

    def seed(self, *args):
        call_command("seed_demo_patients", "--clinic-id", str(self.clinic.id), *args, stdout=StringIO())

    def test_preview_upgrade_repeat(self):
        self.seed("--apply")
        original = Pet.objects.get(record_number="DEMO-01")
        original.name = "Nombre editado"
        original.save()
        self.seed("--agenda")
        self.assertEqual(Pet.objects.count(), 6)
        self.assertFalse(Room.objects.exists())
        self.assertFalse(Appointment.objects.exists())
        self.seed("--agenda", "--apply")
        original.refresh_from_db()
        self.assertEqual(original.name, "Nombre editado")
        self.assertTrue(original.coat_color and original.breed_id)
        self.assertEqual(Owner.objects.count(), 10)
        self.assertEqual(Pet.objects.count(), 12)
        self.assertEqual(Appointment.objects.count(), 12)
        self.assertEqual(Appointment.objects.values("pet_id").distinct().count(), 12)
        self.assertFalse(any(u.has_usable_password() for u in User.objects.filter(role="veterinarian")))
        Appointment.objects.update(status="cancelled")
        self.seed("--agenda", "--apply")
        self.assertEqual(Appointment.objects.filter(status="cancelled").count(), 12)
        self.assertEqual(Appointment.objects.count(), 12)
        for model in (CashSession, Payment, ServiceOrder):
            self.assertFalse(model.objects.exists())

    def test_small_complete_demo(self):
        self.seed("--complete")
        for model in (Pet, Appointment, Payment, User, Item):
            self.assertEqual(model.objects.count(), int(model is User))
        for _ in range(2):
            self.seed("--complete", "--apply")
            self.assertEqual(Pet.objects.count(), 6)
            self.assertEqual(Owner.objects.count(), 4)
            self.assertEqual(Appointment.objects.count(), 3)
            self.assertEqual(Appointment.objects.filter(status="waiting").count(), 1)
            self.assertEqual(Item.objects.count(), 3)
            self.assertEqual(ServiceOrder.objects.count(), 2)
            self.assertEqual(ClinicalNote.objects.count(), 2)
            for model in (CashSession, Payment, Surgery, Vaccination):
                self.assertEqual(model.objects.count(), 1)
        client = APIClient()
        client.force_authenticate(User.objects.get(role="admin"))
        orders = client.get("/api/orders/").json()
        followup = next(order for order in orders if order["balance"] == order["total"])
        self.assertEqual(followup["kind"], "consultation")
        note = client.get(f"/api/encounters/{followup['encounter_id']}/").json()["latest_note"]
        self.assertTrue(note["signed_at"])
        self.assertIn("planilla", note["treatment"])
        url = f"/api/patients/{Vaccination.objects.get().pet_id}/vaccinations/"
        self.assertEqual(client.get(url).json()[0]["vaccine__name"], "Antirrábica")
        other = Clinic.objects.create(name="Otra")
        client.force_authenticate(User.objects.create_user("admin2@example.invalid", clinic=other, role="admin"))
        self.assertEqual(client.get(url).status_code, 404)

    def test_uses_configured_shifts_and_respects_blocks(self):
        self.seed("--agenda", "--apply")
        first = Appointment.objects.order_by("starts_at").first()
        Block.objects.create(clinic=self.clinic, room=first.room, starts_at=first.starts_at,
                             ends_at=first.ends_at, reason="Bloqueado")
        first.delete()
        self.seed("--agenda", "--apply")
        self.assertEqual(Shift.objects.count(), 14)
        self.assertEqual(Appointment.objects.count(), 12)
        self.assertFalse(Appointment.objects.filter(starts_at=first.starts_at).exists())

    def test_upgrade_and_repair_partial_demo_through_api(self):
        self.seed("--agenda", "--apply")
        self.seed("--complete", "--apply")
        self.assertEqual(Pet.objects.count(), 12)
        self.assertEqual(Surgery.objects.count(), 1)
        Surgery.objects.all().delete()
        Allocation.objects.all().delete()
        Payment.objects.all().delete()
        OrderLine.objects.all().delete()
        ServiceOrder.objects.all().delete()
        self.seed("--complete")
        self.assertFalse(Surgery.objects.exists())
        self.assertFalse(ServiceOrder.objects.exists())
        self.seed("--complete", "--apply")
        self.seed("--complete", "--apply")
        client = APIClient()
        client.force_authenticate(User.objects.get(role="admin"))
        day = timezone.localdate()
        for path in (f"surgeries/?date_from={day}&date_to={day}", "orders/", "payments/", "cash-sessions/"):
            response = client.get("/api/" + path)
            self.assertEqual(response.status_code, 200, path)
            self.assertEqual(len(response.json()), 2 if path == "orders/" else 1, path)
