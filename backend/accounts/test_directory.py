from rest_framework.test import APIClient, APITestCase

from clinics.models import Branch, Clinic
from .models import AuditEvent, User, Veterinarian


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
        self.assertEqual(
            set(rows[0]),
            {"id", "full_name", "email", "role", "is_active", "invitation_status", "invitation_expires"},
        )
        self.assertEqual(self.client.post("/api/clinic/users/", {}).status_code, 400)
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

    def create(self, **values):
        payload = dict(full_name="Luis", email="luis@example.org", password="test-Solo.93472", role="receptionist")
        return self.client.post("/api/clinic/users/", {**payload, **values}, format="json")

    def test_account_lifecycle(self):
        response = self.create()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertNotIn("password", response.data)
        user = User.objects.get(pk=response.data["id"])
        self.assertTrue(user.check_password("test-Solo.93472"))
        url = f"/api/clinic/users/{user.pk}/"
        self.assertEqual(self.client.patch(url, {"email": self.admin.email}).status_code, 400)
        self.assertEqual(self.client.patch(url, {"password": "changed"}).status_code, 400)
        self.assertEqual(self.client.patch(url, {"role": "admin", "full_name": "Leo"}).status_code, 200)
        for active in (False, True):
            self.assertEqual(self.client.patch(url, {"is_active": active}, format="json").status_code, 200)
            user.refresh_from_db()
            self.assertEqual(user.is_active, active)
        self.assertEqual(user.full_name, "Leo")
        self.assertEqual(user.role, "admin")
        self.assertEqual(AuditEvent.objects.filter(entity_id=user.pk).count(), 4)
        self.assertEqual(self.client.delete(url).status_code, 405)

    def test_protected_changes(self):
        url = f"/api/clinic/users/{self.admin.pk}/"
        for data in ({"role": "receptionist"}, {"is_active": False}, {"is_staff": True}):
            self.assertEqual(self.client.patch(url, data, format="json").status_code, 400)
        other = User.objects.create_user("other@example.org", clinic=Clinic.objects.create(name="Otra"), role="admin")
        response = self.client.patch(f"/api/clinic/users/{other.pk}/", {"full_name": "Luis"})
        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.create(password="123").status_code, 400)
        self.assertEqual(self.create(clinic=str(other.clinic_id)).status_code, 400)
        for role in ("receptionist", "veterinarian"):
            self.admin.role = role
            self.assertEqual(self.create().status_code, 403)
            self.assertEqual(self.client.patch(url, {"full_name": "X"}).status_code, 403)

    def test_veterinarian_profile_is_atomic(self):
        self.assertEqual(self.create(role="veterinarian").status_code, 400)
        fields = dict(role="veterinarian", license="123", jurisdiction="CABA")
        response = self.create(**fields)
        self.assertEqual(response.status_code, 201, response.data)
        vet = Veterinarian.objects.get(user_id=response.data["id"])
        self.assertEqual(vet.clinic, self.clinic)
        self.assertEqual(self.create(email="dup@example.org", **fields).status_code, 400)
        self.assertFalse(User.objects.filter(email="dup@example.org").exists())
        url = f"/api/clinic/users/{vet.user_id}/"
        self.assertEqual(self.client.patch(url, {"role": "admin"}).status_code, 400)
        self.assertEqual(self.client.patch(url, {"is_active": False}, format="json").status_code, 200)
