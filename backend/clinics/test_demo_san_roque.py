from io import StringIO

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from accounts.models import User
from billing.models import Payment, ServiceOrder
from patients.models import Pet
from surgery.models import Surgery

from .models import Branch, Clinic


class SanRoqueTests(TestCase):
    def seed(self, **options):
        call_command("demo_san_roque", stdout=StringIO(), **options)

    @override_settings(DEBUG=True, PRODUCTION=False)
    def test_empty_development(self):
        self.seed(preview=True)
        self.assertFalse(Clinic.objects.exists())
        self.seed()
        self.assertTrue(Pet.objects.exists())
        self.assertTrue(Payment.objects.exists())
        self.assertTrue(Surgery.objects.exists())

    @override_settings(PRODUCTION=True)
    def test_existing_demo_and_other_clinic(self):
        other = Clinic.objects.create(name="Otra")
        with self.assertRaises(CommandError):
            self.seed()
        demo = Clinic.objects.create(name="Veterinaria San Roque")
        Branch.objects.create(clinic=demo, name="Principal")
        User.objects.create_user("demo@example.invalid", clinic=demo, role="admin")
        self.seed(preview=True)
        self.assertFalse(Pet.objects.exists())
        for _ in range(2):
            self.seed()
            self.assertEqual(Pet.objects.filter(clinic=demo).count(), 6)
            self.assertEqual(ServiceOrder.objects.filter(clinic=demo).count(), 2)
            self.assertEqual(Surgery.objects.filter(clinic=demo).count(), 1)
            self.assertEqual(Payment.objects.filter(clinic=demo).count(), 1)
            self.assertFalse(User.objects.filter(clinic=other).exists())
        Clinic.objects.create(name="San Roque")
        with self.assertRaises(CommandError):
            self.seed()
