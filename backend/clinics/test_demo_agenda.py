from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from accounts.models import User
from appointments.models import Appointment, Block, Room, Shift
from billing.models import CashSession, Payment, ServiceOrder
from patients.models import Owner, Pet
from .models import Branch, Clinic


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
