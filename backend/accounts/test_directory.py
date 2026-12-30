from rest_framework.test import APIClient, APITestCase

from clinics.models import Branch, Clinic
from .models import User


class DirectoryTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(name="Centro")
        Branch.objects.create(clinic=self.clinic, name="Centro", address="Calle 1", phone="123")
        self.admin = User.objects.create_user(
            "admin@example.org", clinic=self.clinic, full_name="Ana", role="admin"
        )
        self.client.force_authenticate(self.admin)

    def test_only_local_accounts_and_public_fields(self):
        User.objects.create_user(
            "local@example.org", clinic=self.clinic, full_name="Luis", role="receptionist", is_active=False
        )
        User.objects.create_user(
            "other@example.org", clinic=Clinic.objects.create(name="Otra"), full_name="Eva", role="admin"
        )
        rows = self.client.get("/api/clinic/users/").json()
        self.assertEqual([row["full_name"] for row in rows], ["Ana", "Luis"])
        self.assertFalse(rows[1]["is_active"])
        self.assertEqual(set(rows[0]), {"id", "full_name", "email", "role", "is_active"})
        self.assertEqual(self.client.post("/api/clinic/users/", {}).status_code, 405)
        profile = self.client.get("/api/clinic/").json()
        self.assertEqual(profile["user_id"], rows[0]["id"])
        self.assertEqual(profile["email"], self.admin.email)

    def test_access(self):
        for role in ("receptionist", "veterinarian"):
            self.admin.role = role
            self.assertEqual(self.client.get("/api/clinic/users/").status_code, 403)
        self.admin.role = "admin"
        self.clinic.active = False
        self.assertEqual(self.client.get("/api/clinic/users/").status_code, 403)
        self.assertEqual(APIClient().get("/api/clinic/users/").status_code, 401)
