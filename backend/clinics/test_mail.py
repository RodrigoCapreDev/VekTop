import re
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.hashers import make_password
from django.core import mail
from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.test import override_settings
from django.utils.timezone import now
from rest_framework.test import APIClient, APITestCase

from accounts.models import AuditEvent, User, UserInvitation, Veterinarian
from accounts.tasks import send_team_invitation_email
from appointments.models import Appointment, Reminder, Room, Shift
from appointments.reminders import make_confirmation_token
from appointments.tasks import dispatch_due_reminders
from clinics.mail import format_sender, is_blocked_recipient
from clinics.models import Branch, Clinic, Operator, PlatformEvent
from clinics.tasks import send_clinic_invitation_email
from patients.models import Owner, Pet, Species
from surgery.models import Surgery, SurgeryType


class MailUtilityTests(APITestCase):
    def test_blocked_recipient_and_sender_formatting(self):
        for blocked in (
            "",
            "sin-arroba",
            "lucia@example.com",
            "ana@example.org",
            "demo@example.invalid",
            "admin@sanroque.example",
            "test@vetline.test",
            "caja@clinica.local",
            "root@localhost",
        ):
            with self.subTest(blocked=blocked):
                self.assertTrue(is_blocked_recipient(blocked))

        for allowed in ("ana@clinicanorte.com.ar", "tutor@gmail.com", "recepcion@vetline.app"):
            with self.subTest(allowed=allowed):
                self.assertFalse(is_blocked_recipient(allowed))

        with override_settings(DEFAULT_FROM_EMAIL="VetLine <avisos@mail.vetline.app>"):
            self.assertEqual(format_sender(), "VetLine <avisos@mail.vetline.app>")
            self.assertIn("avisos@mail.vetline.app", format_sender("Clínica San Roque · VetLine"))

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.dummy.EmailBackend", EMAIL_PROVIDER="dummy")
    def test_command_rejects_dummy_backend(self):
        with self.assertRaisesMessage(CommandError, "EMAIL_PROVIDER=dummy"):
            call_command("test_email", "rodri@clinicanorte.com.ar")

    @override_settings(
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        EMAIL_PROVIDER="resend",
        EMAIL_REPLY_TO="",
    )
    def test_command_blocks_demo_domains_and_sends_to_real_address(self):
        with self.assertRaisesMessage(CommandError, "dominio reservado"):
            call_command("test_email", "lucia@example.com")
        self.assertEqual(len(mail.outbox), 0)

        call_command("test_email", "rodri@clinicanorte.com.ar")
        self.assertEqual(len(mail.outbox), 1)
        sent = mail.outbox[0]
        self.assertEqual(sent.to, ["rodri@clinicanorte.com.ar"])
        self.assertEqual(sent.reply_to, [])
        self.assertIn("Prueba de correo", sent.subject)
        self.assertTrue(any(alt[1] == "text/html" for alt in sent.alternatives))

        for kind in ("clinic-invite", "team-invite", "reminder"):
            with self.subTest(kind=kind):
                call_command("test_email", "rodri@clinicanorte.com.ar", kind=kind)
        self.assertEqual(len(mail.outbox), 4)
        clinic_html = mail.outbox[1].alternatives[0][0]
        team_html = mail.outbox[2].alternatives[0][0]
        self.assertIn("logo-horizontal-light.png", clinic_html)
        self.assertIn("Activar mi clínica", clinic_html)
        self.assertIn("Sumate al equipo", team_html)
        self.assertIn("Aceptar invitación y crear contraseña", team_html)

    def test_celery_app_loaded_with_django_settings_broker(self):
        import config
        from config.celery import app as celery_app

        self.assertIs(config.celery_app, celery_app)
        self.assertIs(send_clinic_invitation_email.app, celery_app)
        self.assertIs(send_team_invitation_email.app, celery_app)
        self.assertEqual(send_clinic_invitation_email.app.main, "vetline")

    @override_settings(
        PLATFORM_REQUIRE_TOTP=False,
        EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
        EMAIL_PROVIDER="resend",
        CELERY_TASK_ALWAYS_EAGER=False,
        CELERY_BROKER_URL="redis://:secret@redis:6379/0",
    )
    def test_broker_failure_does_not_500_invitation_endpoint(self):
        cache.clear()
        op = Operator.objects.create(
            email="op-broker@clinicanorte.com.ar",
            password=make_password("operador-seguro-123"),
            otp_secret="",
        )
        login = self.client.post(
            "/api/platform/login/",
            {"email": op.email, "password": "operador-seguro-123"},
        )
        auth = {"HTTP_AUTHORIZATION": "Platform " + login.data["token"]}
        with patch.object(
            send_clinic_invitation_email, "delay", side_effect=RuntimeError("broker down")
        ) as mocked_delay:
            with self.assertLogs("clinics.mail", level="ERROR"):
                with self.captureOnCommitCallbacks(execute=True):
                    res = self.client.post(
                        "/api/platform/clinics/",
                        {
                            "name": "Clínica Broker Test",
                            "email": "dueno@clinicanorte.com.ar",
                            "full_name": "Dueño",
                            "address": "Calle 1",
                            "locality": "Rosario",
                            "phone": "3415550000",
                        },
                        **auth,
                    )
        self.assertEqual(res.status_code, 201, res.data)
        self.assertTrue(res.data["token"])
        mocked_delay.assert_called_once()


@override_settings(
    PLATFORM_REQUIRE_TOTP=False,
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    EMAIL_PROVIDER="resend",
    CELERY_TASK_ALWAYS_EAGER=True,
    FRONTEND_PANEL_URL="https://panel.vetline.app",
)
class ClinicInvitationMailTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.op = Operator.objects.create(
            email="op@clinicanorte.com.ar",
            password=make_password("operador-seguro-123"),
            otp_secret="",
        )
        login = self.client.post(
            "/api/platform/login/",
            {"email": self.op.email, "password": "operador-seguro-123"},
        )
        self.assertEqual(login.status_code, 200)
        self.auth = {"HTTP_AUTHORIZATION": "Platform " + login.data["token"]}

    def _payload(self, **overrides):
        base = dict(
            name="Veterinaria Norte",
            email="ana@clinicanorte.com.ar",
            full_name="Ana Gómez",
            address="Av. Pellegrini 1200",
            locality="Rosario",
            phone="3415551234",
            plan="Profesional",
        )
        base.update(overrides)
        return base

    def test_create_renew_superseded_and_demo_domain_blocking(self):
        with self.captureOnCommitCallbacks(execute=True):
            created = self.client.post("/api/platform/clinics/", self._payload(), **self.auth)
        self.assertEqual(created.status_code, 201, created.data)
        self.assertTrue(created.data["email_queued"])
        self.assertEqual(len(mail.outbox), 1)
        first_token = created.data["token"]
        self.assertEqual(mail.outbox[0].to, ["ana@clinicanorte.com.ar"])
        self.assertIn(f"https://panel.vetline.app/activar#{first_token}", mail.outbox[0].body)
        self.assertTrue(
            PlatformEvent.objects.filter(
                clinic_id=created.data["id"], action="Invitación enviada por correo"
            ).exists()
        )

        # Deferred invitation sends no email.
        with self.captureOnCommitCallbacks(execute=True):
            deferred = self.client.post(
                "/api/platform/clinics/",
                self._payload(email="luego@clinicanorte.com.ar", defer_invitation=True),
                **self.auth,
            )
        self.assertEqual(deferred.status_code, 201)
        self.assertFalse(deferred.data["email_queued"])
        self.assertEqual(len(mail.outbox), 1)

        # Renewing sends new link; old token is ignored if re-run.
        clinic_url = f"/api/platform/clinics/{created.data['id']}/"
        with self.captureOnCommitCallbacks(execute=True):
            renewed = self.client.post(clinic_url, {"action": "invite"}, **self.auth)
        self.assertEqual(renewed.status_code, 200)
        self.assertTrue(renewed.data["email_queued"])
        self.assertEqual(len(mail.outbox), 2)
        self.assertIn(renewed.data["token"], mail.outbox[1].body)

        clinic = Clinic.objects.get(pk=created.data["id"])
        skipped = send_clinic_invitation_email.apply(
            args=(str(clinic.pk), str(clinic.invitation.pk), first_token)
        ).result
        self.assertEqual(skipped["skipped"], "superseded")
        self.assertEqual(len(mail.outbox), 2)

        # Demo/reserved domain is never emailed.
        with self.captureOnCommitCallbacks(execute=True):
            demo = self.client.post(
                "/api/platform/clinics/",
                self._payload(email="admin@sanroque.example"),
                **self.auth,
            )
        self.assertEqual(demo.status_code, 201)
        self.assertEqual(len(mail.outbox), 2)
        self.assertTrue(
            PlatformEvent.objects.filter(
                clinic_id=demo.data["id"], action="Invitación no enviada"
            ).exists()
        )


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    EMAIL_PROVIDER="resend",
    CELERY_TASK_ALWAYS_EAGER=True,
    FRONTEND_PANEL_URL="https://panel.vetline.app",
)
class PasswordResetTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.clinic = Clinic.objects.create(name="Clínica Sur", active=True)
        self.user = User.objects.create_user(
            "dra.perez@clinicasur.com.ar",
            "ClaveInicialSegura2027!",
            clinic=self.clinic,
            full_name="Dra. Laura Pérez",
            role="veterinarian",
        )
        self.inactive_clinic = Clinic.objects.create(name="Suspendida", active=False)
        self.suspended_user = User.objects.create_user(
            "suspendida@clinicasur.com.ar",
            "ClaveInicialSegura2027!",
            clinic=self.inactive_clinic,
            full_name="Suspendida",
            role="admin",
        )

    def test_request_and_confirm_single_use_and_neutral_responses(self):
        # Unknown email and suspended clinic return neutral 200 without sending mail.
        for addr in ("nadie@clinicasur.com.ar", self.suspended_user.email):
            with self.captureOnCommitCallbacks(execute=True):
                res = self.client.post("/api/auth/password-reset/", {"email": addr})
            self.assertEqual(res.status_code, 200)
            self.assertEqual(res.data, {"sent": True})
        self.assertEqual(len(mail.outbox), 0)

        # Active user receives email with /recuperar#uid.token.
        with self.captureOnCommitCallbacks(execute=True):
            res = self.client.post("/api/auth/password-reset/", {"email": self.user.email})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        match = re.search(r"https://panel\.vetline\.app/recuperar#([^\s]+)", mail.outbox[0].body)
        self.assertIsNotNone(match)
        code = match.group(1)

        # Weak password rejected without consuming token.
        weak = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"code": code, "password": "corta"},
        )
        self.assertEqual(weak.status_code, 400)

        # Strong password resets and invalidates the token.
        new_password = "NuevaClaveMuySegura2027!"
        ok = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"code": code, "password": new_password},
        )
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(ok.data, {"reset": True})

        # Token cannot be reused.
        reused = self.client.post(
            "/api/auth/password-reset/confirm/",
            {"code": code, "password": "OtraClaveMuySegura2027!"},
        )
        self.assertEqual(reused.status_code, 400)

        # Login works only with new password.
        old_login = self.client.post(
            "/api/auth/login/",
            {"email": self.user.email, "password": "ClaveInicialSegura2027!"},
        )
        self.assertEqual(old_login.status_code, 401)
        new_login = self.client.post(
            "/api/auth/login/",
            {"email": self.user.email, "password": new_password},
        )
        self.assertEqual(new_login.status_code, 200)
        self.assertTrue(
            AuditEvent.objects.filter(
                clinic=self.clinic, action="accounts.password_reset.confirm", entity_id=self.user.pk
            ).exists()
        )


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    EMAIL_PROVIDER="resend",
    FRONTEND_PUBLIC_URL="https://vetline.app",
)
class AppointmentReminderAndPublicConfirmTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.clinic = Clinic.objects.create(name="Veterinaria Belgrano", active=True)
        self.branch = Branch.objects.create(
            clinic=self.clinic, name="Central", address="Cabildo 2100", phone="1144445555"
        )
        self.reception = User.objects.create_user(
            "recep@belgrano.com.ar", clinic=self.clinic, full_name="Recepción", role="receptionist"
        )
        self.vet_user = User.objects.create_user(
            "vet@belgrano.com.ar", clinic=self.clinic, full_name="Dr. Martín Díaz", role="veterinarian"
        )
        self.vet = Veterinarian.objects.create(
            clinic=self.clinic, user=self.vet_user, license="MN-501", jurisdiction="CABA"
        )
        self.room = Room.objects.create(
            clinic=self.clinic, branch=self.branch, name="Consultorio 1", kind="consultation"
        )
        self.surg_room = Room.objects.create(
            clinic=self.clinic, branch=self.branch, name="Quirófano 1", kind="surgery"
        )
        target_day = (now() + timedelta(days=3)).date()
        self.target_day = target_day
        for offset in (0, 1):
            d = target_day + timedelta(days=offset)
            Shift.objects.create(
                clinic=self.clinic,
                veterinarian=self.vet,
                room=self.surg_room,
                weekday=d.isoweekday(),
                start_local="08:00",
                end_local="10:00",
                slot_minutes=30,
                valid_from=d - timedelta(days=7),
            )
            Shift.objects.create(
                clinic=self.clinic,
                veterinarian=self.vet,
                room=self.room,
                weekday=d.isoweekday(),
                start_local="10:00",
                end_local="20:00",
                slot_minutes=30,
                valid_from=d - timedelta(days=7),
            )
        self.species = Species.objects.create(clinic=self.clinic, name="Perro")
        self.owner = Owner.objects.create(
            clinic=self.clinic,
            full_name="Carla Méndez",
            phone="1155559999",
            email="carla.mendez@gmail.com",
        )
        self.demo_owner = Owner.objects.create(
            clinic=self.clinic,
            full_name="Demo Tutor",
            phone="1155550000",
            email="demo@example.com",
        )
        self.pet = Pet.objects.create(
            clinic=self.clinic, record_number="HC-10", owner=self.owner, name="Toby", species=self.species
        )
        self.demo_pet = Pet.objects.create(
            clinic=self.clinic, record_number="HC-11", owner=self.demo_owner, name="Luna", species=self.species
        )
        self.client.force_authenticate(self.reception)

    def test_schedule_reschedule_dispatch_retry_and_demo_skip(self):
        # Demo owner email never schedules a reminder.
        demo_res = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(self.demo_pet.pk),
                "veterinarian_id": str(self.vet.pk),
                "day": self.target_day.isoformat(),
                "start_local": "10:00",
                "end_local": "10:30",
                "reason": "Control",
            },
            format="json",
        )
        self.assertEqual(demo_res.status_code, 201, demo_res.data)
        self.assertEqual(Reminder.objects.count(), 0)

        # Real owner schedules a pending email reminder.
        res = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(self.pet.pk),
                "veterinarian_id": str(self.vet.pk),
                "day": self.target_day.isoformat(),
                "start_local": "11:00",
                "end_local": "11:30",
                "reason": "Vacunación anual",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        appt_id = res.data["id"]
        self.assertEqual(Reminder.objects.filter(status="pending").count(), 1)
        old_token = make_confirmation_token(Appointment.objects.get(pk=appt_id))

        # Rescheduling cancels old reminder and creates a fresh one for the new start time.
        resched = self.client.patch(
            f"/api/appointments/{appt_id}/",
            {"start_local": "14:00", "end_local": "14:30"},
            format="json",
        )
        self.assertEqual(resched.status_code, 200, resched.data)
        self.assertEqual(Reminder.objects.filter(status="cancelled").count(), 1)
        active = Reminder.objects.get(status="pending")

        # Old token is invalidated by rescheduling.
        anon = APIClient()
        self.assertEqual(anon.get(f"/api/public/appointments/{old_token}/").status_code, 404)

        # Simulate transient failures -> retry with backoff, then mark failed at 3rd attempt.
        active.scheduled_at = now() - timedelta(minutes=1)
        active.save(update_fields=["scheduled_at"])
        with patch("appointments.tasks.send_transactional_email", side_effect=RuntimeError("timeout")):
            r1 = dispatch_due_reminders()
            self.assertEqual(r1["retry"], 1)
            active.refresh_from_db()
            self.assertEqual(active.status, "pending")
            self.assertEqual(active.attempts, 1)

            # Reset scheduled_at to test successful send on next attempt.
            active.scheduled_at = now() - timedelta(minutes=1)
            active.save(update_fields=["scheduled_at"])

        sent_stats = dispatch_due_reminders()
        self.assertEqual(sent_stats["sent"], 1)
        active.refresh_from_db()
        self.assertEqual(active.status, "sent")
        self.assertIsNotNone(active.sent_at)
        self.assertEqual(active.attempts, 2)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("Toby", mail.outbox[0].subject)
        self.assertIn("Veterinaria Belgrano", mail.outbox[0].from_email)
        self.assertIn("https://vetline.app/confirmar/", mail.outbox[0].body)

        # Idempotent re-run sends nothing.
        self.assertEqual(dispatch_due_reminders()["sent"], 0)
        self.assertEqual(len(mail.outbox), 1)

    def test_public_confirm_and_cancel_endpoint_and_surgery_cascade(self):
        stype = SurgeryType.objects.create(clinic=self.clinic, code="EST", name="Esterilización")
        created = self.client.post(
            "/api/surgeries/",
            {
                "pet_id": str(self.pet.pk),
                "surgery_type_id": str(stype.pk),
                "veterinarian_id": str(self.vet.pk),
                "room_id": str(self.surg_room.pk),
                "day": self.target_day.isoformat(),
                "start_local": "09:00",
                "end_local": "10:00",
                "instructions": "Ayuno de 12 horas.",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)
        surgery = Surgery.objects.get(pk=created.data["id"])
        self.assertEqual(Reminder.objects.filter(appointment=surgery.appointment, status="pending").count(), 1)
        token = make_confirmation_token(surgery.appointment)

        # Public GET exposes safe details only (never owner phone or internal notes).
        anon = APIClient()
        detail = anon.get(f"/api/public/appointments/{token}/")
        self.assertEqual(detail.status_code, 200, detail.data)
        self.assertEqual(detail.data["pet_name"], "Toby")
        self.assertTrue(detail.data["can_confirm"])
        self.assertNotIn("owner_phone", detail.data)
        self.assertNotIn("internal_notes", detail.data)

        # Confirm twice (idempotent).
        c1 = anon.post(f"/api/public/appointments/{token}/", {"action": "confirm"})
        self.assertEqual(c1.status_code, 200)
        self.assertEqual(c1.data["status"], "confirmed")
        c2 = anon.post(f"/api/public/appointments/{token}/", {"action": "confirm"})
        self.assertEqual(c2.status_code, 200)

        # Cancel cascades to planned surgery and pending reminders.
        cancelled = anon.post(f"/api/public/appointments/{token}/", {"action": "cancel"})
        self.assertEqual(cancelled.status_code, 200)
        self.assertEqual(cancelled.data["status"], "cancelled")
        surgery.refresh_from_db()
        self.assertEqual(surgery.status, "cancelled")
        self.assertEqual(
            Reminder.objects.filter(appointment=surgery.appointment, status="cancelled").count(), 1
        )
        self.assertTrue(
            AuditEvent.objects.filter(
                clinic=self.clinic, actor__isnull=True, action="appointments.public_cancel"
            ).exists()
        )

    def test_clinic_settings_toggle_disables_and_cancels_email_reminders(self):
        admin = User.objects.create_user(
            "admin@belgrano.com.ar", clinic=self.clinic, full_name="Admin", role="admin"
        )
        # Create a future appointment while notifications are enabled -> schedules reminder.
        created = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(self.pet.pk),
                "veterinarian_id": str(self.vet.pk),
                "day": self.target_day.isoformat(),
                "start_local": "15:00",
                "end_local": "15:30",
                "reason": "Control",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(Reminder.objects.filter(status="pending").count(), 1)

        # Admin disables email notifications in Configuración -> cancels pending reminders.
        self.client.force_authenticate(admin)
        settings_before = self.client.get("/api/clinic/").data
        self.assertTrue(settings_before["email_notifications_enabled"])
        self.assertTrue(settings_before["email_service_configured"])

        disabled = self.client.put(
            "/api/clinic/",
            {
                "name": self.clinic.name,
                "address": self.branch.address,
                "phone": self.branch.phone,
                "email_notifications_enabled": False,
            },
            format="json",
        )
        self.assertEqual(disabled.status_code, 200, disabled.data)
        self.assertFalse(disabled.data["email_notifications_enabled"])
        self.assertEqual(Reminder.objects.filter(status="pending").count(), 0)
        self.assertEqual(Reminder.objects.filter(status="cancelled").count(), 1)

        # New appointments while disabled do not schedule email reminders.
        second = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(self.pet.pk),
                "veterinarian_id": str(self.vet.pk),
                "day": self.target_day.isoformat(),
                "start_local": "16:00",
                "end_local": "16:30",
                "reason": "Vacuna",
            },
            format="json",
        )
        self.assertEqual(second.status_code, 201, second.data)
        self.assertEqual(Reminder.objects.filter(status="pending").count(), 0)

        # Re-enabling allows future appointments to schedule reminders again.
        enabled = self.client.put(
            "/api/clinic/",
            {
                "name": self.clinic.name,
                "address": self.branch.address,
                "phone": self.branch.phone,
                "email_notifications_enabled": True,
            },
            format="json",
        )
        self.assertEqual(enabled.status_code, 200)
        self.assertTrue(enabled.data["email_notifications_enabled"])
        third = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(self.pet.pk),
                "veterinarian_id": str(self.vet.pk),
                "day": self.target_day.isoformat(),
                "start_local": "17:00",
                "end_local": "17:30",
                "reason": "Desparasitación",
            },
            format="json",
        )
        self.assertEqual(third.status_code, 201, third.data)
        self.assertEqual(Reminder.objects.filter(status="pending").count(), 1)


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    EMAIL_PROVIDER="resend",
    CELERY_TASK_ALWAYS_EAGER=True,
    FRONTEND_PANEL_URL="https://panel.vetline.app",
)
class TeamInvitationMailTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.clinic = Clinic.objects.create(name="Veterinaria Norte", locality="Rosario", active=True)
        self.branch = Branch.objects.create(
            clinic=self.clinic, name="Central", address="Av. Pellegrini 1420", phone="3415551000"
        )
        self.admin = User.objects.create_user(
            "lucia@clinicanorte.com.ar",
            "ClaveAdminSegura2027!",
            clinic=self.clinic,
            full_name="Lucía Fernández",
            role="admin",
        )
        self.client.force_authenticate(self.admin)

    def test_invite_resend_preview_and_activate_team_member(self):
        with self.captureOnCommitCallbacks(execute=True):
            invited = self.client.post(
                "/api/clinic/users/",
                {
                    "full_name": "Dr. Martín Díaz",
                    "email": "martin@clinicanorte.com.ar",
                    "role": "veterinarian",
                    "invite": True,
                    "license": "MP-4821",
                    "jurisdiction": "Santa Fe",
                    "specialty": "Clínica médica",
                },
                format="json",
            )
        self.assertEqual(invited.status_code, 201, invited.data)
        self.assertFalse(invited.data["is_active"])
        self.assertEqual(invited.data["invitation_status"], "pending")
        self.assertTrue(invited.data["email_queued"])
        first_token = invited.data["invitation_token"]
        self.assertTrue(first_token)
        self.assertEqual(len(mail.outbox), 1)
        sent = mail.outbox[0]
        self.assertEqual(sent.to, ["martin@clinicanorte.com.ar"])
        self.assertIn("Lucía Fernández", sent.subject)
        self.assertIn("Veterinaria Norte", sent.subject)
        self.assertIn("Clínica médica", sent.body)
        self.assertIn("MP-4821", sent.body)
        self.assertIn(f"https://panel.vetline.app/activar#{first_token}", sent.body)

        user_id = invited.data["id"]
        # Cannot manually activate before the user sets a password.
        blocked = self.client.patch(
            f"/api/clinic/users/{user_id}/", {"is_active": True}, format="json"
        )
        self.assertEqual(blocked.status_code, 400)

        # Resending rotates token and supersedes the previous email task.
        with self.captureOnCommitCallbacks(execute=True):
            resent = self.client.post(f"/api/clinic/users/{user_id}/invite/", {}, format="json")
        self.assertEqual(resent.status_code, 200, resent.data)
        second_token = resent.data["invitation_token"]
        self.assertNotEqual(second_token, first_token)
        self.assertEqual(len(mail.outbox), 2)

        inv = UserInvitation.objects.get(user_id=user_id)
        skipped = send_team_invitation_email.apply(
            args=(str(self.clinic.pk), str(inv.pk), first_token)
        ).result
        self.assertEqual(skipped["skipped"], "superseded")

        # Preview works for the new token and rejects the superseded one.
        anon = APIClient()
        self.assertEqual(
            anon.post("/api/platform/activate/preview/", {"token": first_token}, format="json").status_code,
            400,
        )
        preview = anon.post("/api/platform/activate/preview/", {"token": second_token}, format="json")
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(preview.data["kind"], "team")
        self.assertEqual(preview.data["clinic_name"], "Veterinaria Norte")
        self.assertEqual(preview.data["role_label"], "Profesional")

        # Rejects missing length, uppercase or symbol; accepts practical 8-char password with both.
        for bad in ("corta", "martin.27", "Martin27"):
            with self.subTest(bad_password=bad):
                res = anon.post(
                    "/api/platform/activate/",
                    {"token": second_token, "password": bad},
                    format="json",
                )
                self.assertEqual(res.status_code, 400)

        activated = anon.post(
            "/api/platform/activate/",
            {"token": second_token, "password": "Martin.27"},
            format="json",
        )
        self.assertEqual(activated.status_code, 200, activated.data)
        self.assertEqual(activated.data["kind"], "team")
        self.assertTrue(activated.data["activated"])

        # Token is single-use.
        self.assertEqual(
            anon.post(
                "/api/platform/activate/",
                {"token": second_token, "password": "Otra.1234"},
                format="json",
            ).status_code,
            400,
        )

        # User can now log in and shows as active without pending invitation.
        login = anon.post(
            "/api/auth/login/",
            {"email": "martin@clinicanorte.com.ar", "password": "Martin.27"},
            format="json",
        )
        self.assertEqual(login.status_code, 200, login.data)
        rows = self.client.get("/api/clinic/users/").json()
        martin = next(r for r in rows if r["id"] == user_id)
        self.assertTrue(martin["is_active"])
        self.assertIsNone(martin["invitation_status"])
