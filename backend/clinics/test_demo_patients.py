from io import StringIO

from django.core.management import call_command, CommandError
from django.test import TestCase

from accounts.models import User
from appointments.models import Appointment
from billing.models import CashSession, Payment, ServiceOrder
from patients.models import Owner, Pet, Species
from .models import Clinic


class DemoPatientsTests(TestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(name="Destino")
        self.other = Clinic.objects.create(name="Otra")

    def seed(self, *args):
        call_command("seed_demo_patients", "--clinic-id", str(self.clinic.pk), *args, stdout=StringIO())

    def test_preview_and_repeat(self):
        self.seed()
        for model in (Owner, Pet, Species):
            self.assertFalse(model.objects.exists())
        self.seed("--apply")
        pet = Pet.objects.get(record_number="DEMO-01")
        pet.name = "Editado"
        pet.active = False
        pet.save()
        self.seed("--apply")
        pet.refresh_from_db()
        self.assertEqual(pet.name, "Editado")
        self.assertFalse(pet.active)
        self.assertEqual(Pet.objects.filter(clinic=self.clinic).count(), 6)
        self.assertEqual(Owner.objects.filter(clinic=self.clinic).count(), 4)
        for model in (Owner, Pet, Species):
            self.assertFalse(model.objects.filter(clinic=self.other).exists())
        for model in (User, Appointment, CashSession, Payment, ServiceOrder):
            self.assertFalse(model.objects.exists())

    def test_conflict_rolls_back(self):
        species = Species.objects.create(clinic=self.clinic, name="Gato")
        owner = Owner.objects.create(clinic=self.clinic, full_name="Cliente", phone="000")
        Pet.objects.create(clinic=self.clinic, owner=owner, species=species,
                           name="Original", record_number="DEMO-06")
        with self.assertRaises(CommandError):
            self.seed("--apply")
        self.assertEqual(Pet.objects.get().name, "Original")
        self.assertEqual(Owner.objects.count(), 1)
        self.assertEqual(Species.objects.count(), 1)
