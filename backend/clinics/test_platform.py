from datetime import timedelta
from unittest.mock import patch

import pyotp
from django.contrib.auth.hashers import make_password
from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.test import override_settings
from django.utils.timezone import now
from rest_framework.test import APITestCase

from .models import Clinic, Invitation, Operator, PlatformEvent

ROOT = "/api/platform/"
LIST = ROOT + "clinics/"
DATA = dict(name="Veterinaria Norte", email="admin@example.org", full_name="Ana",
            address="Calle 5", locality="Rosario", phone="123", plan="Inicial")


@override_settings(PLATFORM_REQUIRE_TOTP=False, PLATFORM_MIN_PASSWORD_LENGTH=8)
class PasswordTests(APITestCase):
    def test_configurable_minimum(self):
        for minimum in (8, 14):
            with self.subTest(minimum=minimum), override_settings(PLATFORM_MIN_PASSWORD_LENGTH=minimum):
                with patch("clinics.management.commands.platform_operator.getpass", return_value="x" * (minimum - 1)):
                    with self.assertRaisesMessage(CommandError, f"al menos {minimum} caracteres"):
                        call_command("platform_operator", "short@example.org")

    def test_password_only(self):
        cache.clear()
        email = "operator@example.org"
        password = "testpass"
        with patch("clinics.management.commands.platform_operator.getpass", side_effect=[password, password]):
            call_command("platform_operator", email)
        self.assertFalse(Operator.objects.get(email=email).otp_secret)
        payload = dict(email=email, password=password)
        self.assertEqual(self.client.post(ROOT + "login/", dict(email=email, password="bad")).status_code, 403)
        for _ in range(2):
            self.assertIn("token", self.client.post(ROOT + "login/", payload).data)
        with override_settings(PLATFORM_REQUIRE_TOTP=True):
            self.assertEqual(self.client.post(ROOT + "login/", payload).status_code, 403)


@override_settings(PLATFORM_REQUIRE_TOTP=True)
class PlatformTests(APITestCase):
    def setUp(self):
        cache.clear()
        secret = pyotp.random_base32()
        self.op = Operator.objects.create(email="op@example.org", password=make_password("test"), otp_secret=secret)
        stamp = now()
        payload = dict(email=self.op.email, password="test", code=pyotp.TOTP(secret).at(stamp))
        with patch("clinics.platform_api.now", return_value=stamp):
            challenge = self.client.post(ROOT + "login/", dict(email=self.op.email, password="test"))
            self.assertEqual(challenge.data, {"requires_code": True})
            login = self.client.post(ROOT + "login/", payload)
            self.assertEqual(login.status_code, 200)
            self.assertEqual(self.client.post(ROOT + "login/", payload).status_code, 403)
        self.auth = {"HTTP_AUTHORIZATION": "Platform " + login.data["token"]}
        response = self.client.post(LIST, DATA, **self.auth)
        self.assertEqual(response.status_code, 201, response.data)
        self.url = LIST + str(response.data["id"]) + "/"
        self.activation = dict(token=response.data["token"], password="Test-password-123")

    def test_access(self):
        self.assertEqual(self.client.get(LIST).status_code, 403)
        self.assertEqual(self.client.get("/api/clinic/", **self.auth).status_code, 401)
        self.assertEqual(self.client.post(LIST, DATA, **self.auth).status_code, 400)
        self.assertEqual(Clinic.objects.count(), 1)
        self.assertEqual(self.client.get(LIST, **self.auth).data[0]["status"], "Pendiente")
        self.assertEqual(self.client.post(ROOT + "activate/", self.activation).status_code, 200)
        self.assertEqual(self.client.post(ROOT + "activate/", self.activation).status_code, 400)
        jwt = self.client.post("/api/auth/login/", dict(email=DATA["email"], password=self.activation["password"])).data
        headers = {"HTTP_AUTHORIZATION": "Bearer " + jwt["access"]}
        self.assertEqual(self.client.get(LIST, **headers).status_code, 403)
        self.assertEqual(self.client.post(LIST, DATA, **headers).status_code, 403)
        self.assertEqual(self.client.get("/api/clinic/", **headers).status_code, 200)
        self.assertEqual(self.client.post(self.url, {"action": "suspend"}, **self.auth).status_code, 400)
        self.assertEqual(self.client.post(self.url, {"action": "suspend", "reason": "test"}, **self.auth).status_code, 200)
        self.assertEqual(self.client.get("/api/clinic/", **headers).status_code, 401)
        self.assertEqual(self.client.post("/api/auth/refresh/", {"refresh": jwt["refresh"]}).status_code, 401)
        self.assertEqual(self.client.post(self.url, {"action": "resume"}, **self.auth).status_code, 200)
        self.assertEqual(self.client.get(self.url, **self.auth).data["users"], 1)
        self.assertEqual(PlatformEvent.objects.count(), 4)

    def test_deferred_invitation(self):
        response = self.client.post(LIST, {**DATA, "email": "next@example.org", "defer_invitation": True}, **self.auth)
        self.assertIsNone(response.data["token"])
        url = LIST + str(response.data["id"]) + "/"
        self.assertIsNone(self.client.get(url, **self.auth).data["expires"])
        invitation = self.client.post(url, {"action": "invite"}, **self.auth)
        self.assertTrue(invitation.data["token"])
        self.assertIsNotNone(self.client.get(url, **self.auth).data["expires"])

    def test_logout(self):
        self.assertEqual(self.client.post(ROOT + "logout/", **self.auth).status_code, 200)
        self.assertEqual(self.client.get(LIST, **self.auth).status_code, 403)

    def test_renew(self):
        result = self.client.post(self.url, {"action": "invite"}, **self.auth)
        self.assertEqual(self.client.post(ROOT + "activate/", self.activation).status_code, 400)
        self.activation["token"] = result.data["token"]
        Invitation.objects.update(expires=now() - timedelta(minutes=1))
        self.assertEqual(self.client.post(ROOT + "activate/", self.activation).status_code, 400)
        self.assertEqual(self.client.post(self.url, {"action": "edit", **DATA, "name": "Actualizada"}, **self.auth).status_code, 200)
        self.assertEqual(Clinic.objects.get().name, "Actualizada")
        self.op.active = False
        self.op.save()
        self.assertEqual(self.client.get(LIST, **self.auth).status_code, 403)
