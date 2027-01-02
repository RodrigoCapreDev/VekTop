from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from accounts.models import AuditEvent, User, Veterinarian
from clinics.models import Branch, Clinic
from patients.models import Owner, Pet, Species
from .models import Appointment, Room, Shift


class SchedulingApiTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(name="Clínica Norte")
        self.branch = Branch.objects.create(
            clinic=self.clinic, name="Principal", address="Av. Cabildo 1200", phone="1155501000"
        )
        self.admin = User.objects.create_user(
            "admin@norte.example", clinic=self.clinic, role=User.Role.ADMIN, full_name="Admin Norte"
        )
        self.reception = User.objects.create_user(
            "recep@norte.example",
            clinic=self.clinic,
            role=User.Role.RECEPTIONIST,
            full_name="Camila",
        )
        self.vet1_user = User.objects.create_user(
            "valeria@norte.example",
            clinic=self.clinic,
            role=User.Role.VETERINARIAN,
            full_name="Valeria Gómez",
        )
        self.vet1 = Veterinarian.objects.create(
            clinic=self.clinic,
            user=self.vet1_user,
            license="MN-101",
            jurisdiction="CABA",
            specialty="Clínica médica",
        )
        self.vet2_user = User.objects.create_user(
            "tomas@norte.example",
            clinic=self.clinic,
            role=User.Role.VETERINARIAN,
            full_name="Tomás Alarcón",
        )
        self.vet2 = Veterinarian.objects.create(
            clinic=self.clinic,
            user=self.vet2_user,
            license="MN-102",
            jurisdiction="CABA",
            specialty="Cirugía",
        )
        self.room1 = Room.objects.create(
            clinic=self.clinic, branch=self.branch, name="Consultorio 1", kind="consultation"
        )
        self.room2 = Room.objects.create(
            clinic=self.clinic, branch=self.branch, name="Consultorio 2", kind="consultation"
        )

        self.other_clinic = Clinic.objects.create(name="Clínica Sur")
        self.other_branch = Branch.objects.create(
            clinic=self.other_clinic, name="Principal", address="Av. Mitre 500", phone="1155502000"
        )
        other_vet_user = User.objects.create_user(
            "otro@sur.example",
            clinic=self.other_clinic,
            role=User.Role.VETERINARIAN,
            full_name="Otro Vet",
        )
        self.other_vet = Veterinarian.objects.create(
            clinic=self.other_clinic, user=other_vet_user, license="MN-999", jurisdiction="CABA"
        )
        self.other_room = Room.objects.create(
            clinic=self.other_clinic, branch=self.other_branch, name="Sala Sur", kind="consultation"
        )

        self.client.force_authenticate(self.admin)

    def next_weekday(self, iso_weekday):
        tz = ZoneInfo(self.clinic.timezone)
        today = timezone.now().astimezone(tz).date()
        delta = (iso_weekday - today.isoweekday()) % 7
        return today + timedelta(days=delta)

    def make_appointment(self, day, start_t, end_t, vet=None, room=None, status="confirmed"):
        tz = ZoneInfo(self.clinic.timezone)
        species, _ = Species.objects.get_or_create(clinic=self.clinic, name="Perro")
        owner = Owner.objects.create(clinic=self.clinic, full_name="Lucía", phone="1155503333")
        pet = Pet.objects.create(
            clinic=self.clinic,
            owner=owner,
            species=species,
            name="Milo",
            record_number=f"HC-{Pet.objects.count() + 1}",
        )
        return Appointment.objects.create(
            clinic=self.clinic,
            pet=pet,
            owner=owner,
            veterinarian=vet or self.vet1,
            room=room or self.room1,
            starts_at=datetime.combine(day, start_t, tzinfo=tz),
            ends_at=datetime.combine(day, end_t, tzinfo=tz),
            status=status,
            reason="Control",
            created_by=self.reception,
        )

    def test_cannot_deactivate_professional_with_future_appointment(self):
        day = self.next_weekday(1) + timedelta(days=7)
        appointment = self.make_appointment(day, time(9), time(10))
        url = f"/api/clinic/users/{self.vet1_user.pk}/"
        self.assertEqual(self.client.patch(url, {"is_active": False}, format="json").status_code, 400)
        self.vet1_user.refresh_from_db()
        self.assertTrue(self.vet1_user.is_active)
        appointment.status = "cancelled"
        appointment.save()
        self.assertEqual(self.client.patch(url, {"is_active": False}, format="json").status_code, 200)

    def test_veterinarians_list_and_isolation(self):
        inactive_user = User.objects.create_user(
            "baja@norte.example",
            clinic=self.clinic,
            role=User.Role.VETERINARIAN,
            full_name="Inactivo",
            is_active=False,
        )
        Veterinarian.objects.create(
            clinic=self.clinic, user=inactive_user, license="MN-103", jurisdiction="CABA"
        )
        inactive_profile_user = User.objects.create_user(
            "perfil@norte.example",
            clinic=self.clinic,
            role=User.Role.VETERINARIAN,
            full_name="Sin Perfil",
        )
        Veterinarian.objects.create(
            clinic=self.clinic,
            user=inactive_profile_user,
            license="MN-104",
            jurisdiction="CABA",
            active=False,
        )

        for user in (self.admin, self.reception, self.vet1_user):
            self.client.force_authenticate(user)
            response = self.client.get("/api/veterinarians/")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(
                [row["full_name"] for row in response.data],
                ["Tomás Alarcón", "Valeria Gómez"],
            )

        self.assertEqual(
            self.client.get(f"/api/veterinarians/{self.other_vet.id}/").status_code, 404
        )
        self.assertEqual(self.client.post("/api/veterinarians/", {}).status_code, 403)
        self.assertEqual(APIClient().get("/api/veterinarians/").status_code, 401)

        self.client.force_authenticate(self.vet1_user)
        clinic_data = self.client.get("/api/clinic/").data
        self.assertEqual(clinic_data["veterinarian_id"], str(self.vet1.id))

    def test_professional_schedule_before_and_after_invitation(self):
        from unittest.mock import patch

        url = "/api/veterinarians/"
        profile = {"full_name": "Sol Díaz", "license": "M-998", "jurisdiction": "CABA"}
        self.client.force_authenticate(self.reception)
        self.assertEqual(self.client.post(url, profile).status_code, 403)
        self.client.force_authenticate(self.admin)
        count = User.objects.count()
        result = self.client.post(url, profile)
        self.assertEqual(result.status_code, 201, result.data)
        vet = Veterinarian.objects.get(pk=result.data["id"])
        self.assertIsNone(vet.user_id)
        self.assertEqual(User.objects.count(), count)
        self.assertEqual(self.client.post(url, profile).status_code, 400)
        Shift.objects.create(
            clinic=self.clinic, veterinarian=vet, room=self.room1, weekday=1,
            start_local=time(8), end_local=time(13),
            valid_from=timezone.now().astimezone(ZoneInfo(self.clinic.timezone)).date(),
        )
        self.client.force_authenticate(self.reception)
        booking = self.client.post("/api/appointments/", {
            "quick_pet": {"name": "Bono", "species": "Perro", "owner": {"full_name": "Diego", "phone": "1155509999"}},
            "veterinarian_id": str(vet.pk), "day": self.next_weekday(1).isoformat(),
            "start_local": "09:00", "end_local": "09:30", "reason": "Control",
        }, format="json")
        self.assertEqual(booking.status_code, 201, booking.data)
        self.assertEqual(booking.data["veterinarian_name"], vet.full_name)
        invite_url = f"{url}{vet.pk}/invite/"
        data = {"email": "sol@example.org"}
        self.assertEqual(self.client.post(invite_url, data).status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.post(f"{url}{self.other_vet.pk}/invite/", data).status_code, 404)
        with patch("accounts.views.enqueue_email_task", return_value=False):
            invited = self.client.post(invite_url, data)
        self.assertEqual(invited.status_code, 200, invited.data)
        self.assertEqual(self.client.post(invite_url, data).status_code, 400)
        vet.refresh_from_db()
        self.assertFalse(vet.user.is_active)
        self.assertFalse(vet.user.has_usable_password())
        self.assertEqual(self.client.get(f"{url}{vet.pk}/").data["access"], "invited")
        activation = APIClient().post("/api/platform/activate/", {
            "token": invited.data["invitation_token"], "password": "Test-only-4931",
        })
        self.assertEqual(activation.status_code, 200, activation.data)
        self.assertEqual(self.client.get(f"{url}{vet.pk}/").data["access"], "active")
        self.assertEqual(Appointment.objects.get(pk=booking.data["id"]).veterinarian_id, vet.pk)
        self.assertTrue(Shift.objects.filter(veterinarian=vet).exists())

    def test_invite_on_professional_creation(self):
        from unittest.mock import patch

        self.client.force_authenticate(self.admin)
        data = {"full_name": "Luis", "license": "M-33", "jurisdiction": "CABA", "invite": True}
        url = "/api/veterinarians/"
        self.assertEqual(self.client.post(url, data, format="json").status_code, 400)
        data["email"] = self.admin.email
        self.assertEqual(self.client.post(url, data, format="json").status_code, 400)
        self.assertFalse(Veterinarian.objects.filter(license="M-33").exists())
        data["email"] = "luis@example.org"
        with patch("accounts.views.enqueue_email_task", return_value=False):
            result = self.client.post(url, data, format="json")
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data["access"], "invited")
        self.assertIn("invitation_token", result.data)

    def test_rooms_crud_permissions_and_archive(self):
        self.client.force_authenticate(self.reception)
        self.assertEqual(len(self.client.get("/api/rooms/").data), 2)
        self.assertEqual(self.client.post("/api/rooms/", {"name": "Quirófano"}).status_code, 403)
        self.assertEqual(
            self.client.patch(f"/api/rooms/{self.room1.id}/", {"name": "X"}).status_code, 403
        )
        self.assertEqual(self.client.delete(f"/api/rooms/{self.room1.id}/").status_code, 403)

        self.client.force_authenticate(self.admin)
        created = self.client.post(
            "/api/rooms/", {"name": "Quirófano 1", "kind": "surgery"}, format="json"
        )
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data["kind"], "surgery")
        room_id = created.data["id"]

        # Duplicate name (case-insensitive) rejected.
        dup = self.client.post("/api/rooms/", {"name": "quirófano 1"}, format="json")
        self.assertEqual(dup.status_code, 400)

        # Partial update preserves kind.
        patched = self.client.patch(
            f"/api/rooms/{room_id}/", {"name": "Quirófano Central"}, format="json"
        )
        self.assertEqual(patched.status_code, 200, patched.data)
        self.assertEqual(patched.data["kind"], "surgery")

        # Cross-clinic isolation.
        self.assertEqual(self.client.get(f"/api/rooms/{self.other_room.id}/").status_code, 404)
        self.assertEqual(
            self.client.delete(f"/api/rooms/{self.other_room.id}/").status_code, 404
        )

        # Cannot archive room with active shift.
        today = timezone.now().astimezone(ZoneInfo(self.clinic.timezone)).date()
        shift = Shift.objects.create(
            clinic=self.clinic,
            veterinarian=self.vet1,
            room_id=room_id,
            weekday=1,
            start_local=time(9, 0),
            end_local=time(12, 0),
            valid_from=today,
        )
        self.assertEqual(self.client.delete(f"/api/rooms/{room_id}/").status_code, 400)

        # Close shift in the past, add active future appointment -> still blocked.
        shift.valid_from = today - timedelta(days=5)
        shift.valid_to = today - timedelta(days=1)
        shift.save()
        appt = self.make_appointment(
            self.next_weekday(1), time(9, 0), time(9, 30), room=Room.objects.get(pk=room_id)
        )
        self.assertEqual(self.client.delete(f"/api/rooms/{room_id}/").status_code, 400)

        # Cancel appointment -> archive succeeds and preserves record.
        appt.status = "cancelled"
        appt.save(update_fields=["status"])
        self.assertEqual(self.client.delete(f"/api/rooms/{room_id}/").status_code, 204)
        self.assertEqual(self.client.get(f"/api/rooms/{room_id}/").status_code, 404)
        self.assertFalse(Room.objects.get(pk=room_id).active)
        self.assertTrue(
            AuditEvent.objects.filter(
                clinic=self.clinic, action="scheduling.room.archive", entity_id=room_id
            ).exists()
        )

    def test_weekly_shifts_atomic_replace_swap_and_history(self):
        today = timezone.now().astimezone(ZoneInfo(self.clinic.timezone)).date()
        past = today - timedelta(days=7)
        kept = Shift.objects.create(
            clinic=self.clinic,
            veterinarian=self.vet1,
            room=self.room1,
            weekday=1,
            start_local=time(8, 0),
            end_local=time(13, 0),
            slot_minutes=30,
            valid_from=past,
        )
        replaced = Shift.objects.create(
            clinic=self.clinic,
            veterinarian=self.vet2,
            room=self.room1,
            weekday=1,
            start_local=time(13, 0),
            end_local=time(18, 0),
            slot_minutes=30,
            valid_from=past,
        )

        # Keep first shift, change second to room2 -> replaced gets closed yesterday.
        res = self.client.put(
            "/api/shifts/",
            {
                "shifts": [
                    {
                        "weekday": 1,
                        "veterinarian_id": str(self.vet1.id),
                        "room_id": str(self.room1.id),
                        "start_local": "08:00",
                        "end_local": "13:00",
                        "slot_minutes": 30,
                    },
                    {
                        "weekday": 1,
                        "veterinarian_id": str(self.vet2.id),
                        "room_id": str(self.room2.id),
                        "start_local": "08:00",
                        "end_local": "13:00",
                        "slot_minutes": 20,
                    },
                ]
            },
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(len(res.data), 2)
        kept.refresh_from_db()
        replaced.refresh_from_db()
        self.assertIsNone(kept.valid_to)
        self.assertEqual(kept.valid_from, past)
        self.assertEqual(replaced.valid_to, today - timedelta(days=1))

        # Swap room1 <-> room2 on the same day atomically without exclusion collision.
        swap = self.client.put(
            "/api/shifts/",
            {
                "shifts": [
                    {
                        "weekday": 1,
                        "veterinarian_id": str(self.vet1.id),
                        "room_id": str(self.room2.id),
                        "start_local": "08:00",
                        "end_local": "13:00",
                        "slot_minutes": 30,
                    },
                    {
                        "weekday": 1,
                        "veterinarian_id": str(self.vet2.id),
                        "room_id": str(self.room1.id),
                        "start_local": "08:00",
                        "end_local": "13:00",
                        "slot_minutes": 30,
                    },
                ]
            },
            format="json",
        )
        self.assertEqual(swap.status_code, 200, swap.data)
        self.assertEqual(
            len(self.client.get(f"/api/shifts/?weekday=1&room_id={self.room1.id}").data), 1
        )
        self.assertEqual(
            len(self.client.get(f"/api/shifts/?veterinarian_id={self.vet1.id}").data), 1
        )
        self.assertEqual(self.client.get("/api/shifts/?weekday=9").status_code, 400)
        self.assertEqual(self.client.get("/api/shifts/?room_id=bad").status_code, 400)

        # Receptionist can read shifts but cannot update.
        self.client.force_authenticate(self.reception)
        self.assertEqual(len(self.client.get("/api/shifts/").data), 2)
        self.assertEqual(self.client.put("/api/shifts/", {"shifts": []}, format="json").status_code, 403)

    def test_weekly_shifts_validation_and_isolation(self):
        base = {
            "weekday": 2,
            "veterinarian_id": str(self.vet1.id),
            "room_id": str(self.room1.id),
            "start_local": "08:00",
            "end_local": "13:00",
            "slot_minutes": 30,
        }
        # Contiguous same room is valid.
        ok = self.client.put(
            "/api/shifts/",
            {
                "shifts": [
                    base,
                    {**base, "veterinarian_id": str(self.vet2.id), "start_local": "13:00", "end_local": "18:00"},
                ]
            },
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)

        # Overlapping same room rejected.
        room_overlap = self.client.put(
            "/api/shifts/",
            {
                "shifts": [
                    base,
                    {**base, "veterinarian_id": str(self.vet2.id), "start_local": "12:59", "end_local": "18:00"},
                ]
            },
            format="json",
        )
        self.assertEqual(room_overlap.status_code, 400)
        self.assertIn("Consultorio 1", str(room_overlap.data))

        # Overlapping same vet across rooms rejected.
        vet_overlap = self.client.put(
            "/api/shifts/",
            {
                "shifts": [
                    base,
                    {**base, "room_id": str(self.room2.id), "start_local": "10:00", "end_local": "14:00"},
                ]
            },
            format="json",
        )
        self.assertEqual(vet_overlap.status_code, 400)
        self.assertIn("Valeria Gómez", str(vet_overlap.data))

        # Invalid times, weekday, slot_minutes, and foreign tenant objects rejected.
        invalid_cases = [
            {**base, "start_local": "13:00", "end_local": "13:00"},
            {**base, "start_local": "08:00:30", "end_local": "12:00"},
            {**base, "weekday": 0},
            {**base, "slot_minutes": 0},
            {**base, "veterinarian_id": str(self.other_vet.id)},
            {**base, "room_id": str(self.other_room.id)},
        ]
        for bad in invalid_cases:
            response = self.client.put("/api/shifts/", {"shifts": [bad]}, format="json")
            self.assertEqual(response.status_code, 400, bad)

        self.assertEqual(APIClient().get("/api/shifts/").status_code, 401)

    def test_weekly_shifts_protect_active_future_appointments(self):
        monday = self.next_weekday(1)
        initial = {
            "weekday": 1,
            "veterinarian_id": str(self.vet1.id),
            "room_id": str(self.room1.id),
            "start_local": "08:00",
            "end_local": "13:00",
            "slot_minutes": 30,
        }
        self.assertEqual(
            self.client.put("/api/shifts/", {"shifts": [initial]}, format="json").status_code, 200
        )

        appt = self.make_appointment(monday, time(10, 0), time(10, 30))

        # Removing shift, changing room, or shrinking past appointment end all fail.
        for candidate in (
            [],
            [{**initial, "room_id": str(self.room2.id)}],
            [{**initial, "end_local": "10:15"}],
        ):
            res = self.client.put("/api/shifts/", {"shifts": candidate}, format="json")
            self.assertEqual(res.status_code, 400)
            self.assertIn("Milo", str(res.data))
            self.assertIn("Consultorio 1", str(res.data))

        # Narrowing while still covering 10:00–10:30 succeeds.
        narrow = self.client.put(
            "/api/shifts/",
            {"shifts": [{**initial, "start_local": "09:00", "end_local": "12:00"}]},
            format="json",
        )
        self.assertEqual(narrow.status_code, 200, narrow.data)

        # Past active appointment does not block clearing schedule once future one is cancelled.
        yesterday = timezone.now().astimezone(ZoneInfo(self.clinic.timezone)).date() - timedelta(days=1)
        self.make_appointment(yesterday, time(9, 0), time(9, 30), status="confirmed")
        appt.status = "cancelled"
        appt.save(update_fields=["status"])

        cleared = self.client.put("/api/shifts/", {"shifts": []}, format="json")
        self.assertEqual(cleared.status_code, 200, cleared.data)
        self.assertEqual(cleared.data, [])

    def test_veterinarian_specialty_update_and_permissions(self):
        self.client.force_authenticate(self.reception)
        self.assertEqual(
            self.client.patch(
                f"/api/veterinarians/{self.vet1.id}/", {"specialty": "Cardiología"}, format="json"
            ).status_code,
            403,
        )
        self.client.force_authenticate(self.admin)
        res = self.client.patch(
            f"/api/veterinarians/{self.vet1.id}/", {"specialty": "Cardiología"}, format="json"
        )
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["specialty"], "Cardiología")
        self.client.force_authenticate(self.vet1_user)
        self.assertEqual(self.client.get("/api/clinic/").data["veterinarian_specialty"], "Cardiología")

    def test_appointments_booking_atomic_quick_create_and_transitions(self):
        monday = self.next_weekday(1)
        today = timezone.now().astimezone(ZoneInfo(self.clinic.timezone)).date()
        Shift.objects.create(
            clinic=self.clinic,
            veterinarian=self.vet1,
            room=self.room1,
            weekday=1,
            start_local=time(8, 0),
            end_local=time(13, 0),
            valid_from=today,
        )
        Shift.objects.create(
            clinic=self.clinic,
            veterinarian=self.vet2,
            room=self.room1,
            weekday=1,
            start_local=time(13, 0),
            end_local=time(18, 0),
            valid_from=today,
        )

        # Atomic quick-pet booking fails cleanly when outside shift -> no Owner/Pet left behind.
        bad_quick = self.client.post(
            "/api/appointments/",
            {
                "quick_pet": {
                    "name": "Bono",
                    "species": "Perro",
                    "owner": {"full_name": "Diego", "phone": "1155509999"},
                },
                "veterinarian_id": str(self.vet1.id),
                "day": monday.isoformat(),
                "start_local": "12:45",
                "end_local": "13:15",
                "reason": "Control",
            },
            format="json",
        )
        self.assertEqual(bad_quick.status_code, 400)
        self.assertFalse(Pet.objects.filter(clinic=self.clinic, name="Bono").exists())
        self.assertFalse(Owner.objects.filter(clinic=self.clinic, full_name="Diego").exists())

        # Valid quick-pet booking creates Owner + Pet + Appointment atomically.
        self.client.force_authenticate(self.reception)
        first = self.client.post(
            "/api/appointments/",
            {
                "quick_pet": {
                    "name": "Bono",
                    "species": "Perro",
                    "owner": {"full_name": "Diego", "phone": "1155509999"},
                },
                "veterinarian_id": str(self.vet1.id),
                "day": monday.isoformat(),
                "start_local": "09:00",
                "end_local": "09:30",
                "reason": "Vacunación",
                "internal_notes": "Trae libreta",
            },
            format="json",
        )
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(first.data["room_name"], "Consultorio 1")
        self.assertEqual(first.data["veterinarian_specialty"], "Clínica médica")
        pet_id = first.data["pet_id"]

        # Contiguous appointment at 09:30-10:00 succeeds; overlapping 09:15-09:45 fails.
        contiguous = self.client.post(
            "/api/appointments/",
            {
                "pet_id": pet_id,
                "veterinarian_id": str(self.vet1.id),
                "day": monday.isoformat(),
                "start_local": "09:30",
                "end_local": "10:00",
                "reason": "Control",
            },
            format="json",
        )
        self.assertEqual(contiguous.status_code, 201, contiguous.data)
        overlap = self.client.post(
            "/api/appointments/",
            {
                "pet_id": pet_id,
                "veterinarian_id": str(self.vet1.id),
                "day": monday.isoformat(),
                "start_local": "09:15",
                "end_local": "09:45",
                "reason": "Choque",
            },
            format="json",
        )
        self.assertEqual(overlap.status_code, 400)

        # Query filters work.
        self.assertEqual(
            len(self.client.get(f"/api/appointments/?date={monday.isoformat()}&pet_id={pet_id}").data),
            2,
        )

        # Reschedule first appointment to 10:00-10:30.
        appt_id = first.data["id"]
        rescheduled = self.client.patch(
            f"/api/appointments/{appt_id}/",
            {"start_local": "10:00", "end_local": "10:30"},
            format="json",
        )
        self.assertEqual(rescheduled.status_code, 200, rescheduled.data)
        self.assertEqual(rescheduled.data["start_local"], "10:00")

        # Vet role: cannot POST or edit another vet's appointment, CAN transition own appointment.
        self.client.force_authenticate(self.vet1_user)
        self.assertEqual(
            self.client.post(
                "/api/appointments/",
                {
                    "pet_id": pet_id,
                    "veterinarian_id": str(self.vet1.id),
                    "day": monday.isoformat(),
                    "start_local": "11:00",
                    "end_local": "11:30",
                    "reason": "No permitido",
                },
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/appointments/{appt_id}/", {"start_local": "11:00", "end_local": "11:30"}, format="json"
            ).status_code,
            403,
        )
        # Valid status progression: pending -> waiting -> attended.
        self.assertEqual(
            self.client.patch(
                f"/api/appointments/{appt_id}/", {"status": "waiting"}, format="json"
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.patch(
                f"/api/appointments/{appt_id}/",
                {"status": "attended", "internal_notes": "Sin novedades"},
                format="json",
            ).status_code,
            200,
        )
        # Terminal attended cannot move back to confirmed.
        self.assertEqual(
            self.client.patch(
                f"/api/appointments/{appt_id}/", {"status": "confirmed"}, format="json"
            ).status_code,
            400,
        )

        # Cancel second appointment frees slot 09:30-10:00 for a new booking.
        self.client.force_authenticate(self.reception)
        self.assertEqual(
            self.client.patch(
                f"/api/appointments/{contiguous.data['id']}/", {"status": "cancelled"}, format="json"
            ).status_code,
            200,
        )
        rebooked = self.client.post(
            "/api/appointments/",
            {
                "pet_id": pet_id,
                "veterinarian_id": str(self.vet1.id),
                "day": monday.isoformat(),
                "start_local": "09:30",
                "end_local": "10:00",
                "reason": "Reemplazo",
            },
            format="json",
        )
        self.assertEqual(rebooked.status_code, 201, rebooked.data)
        self.assertEqual(self.client.delete(f"/api/appointments/{rebooked.data['id']}/").status_code, 405)

    def test_overbooking_and_waiting_timer(self):
        monday = self.next_weekday(1)
        today = timezone.now().astimezone(ZoneInfo(self.clinic.timezone)).date()
        Shift.objects.create(
            clinic=self.clinic,
            veterinarian=self.vet1,
            room=self.room1,
            weekday=1,
            start_local=time(8, 0),
            end_local=time(13, 0),
            slot_minutes=30,
            valid_from=today - timedelta(days=7),
        )
        owner = Owner.objects.create(clinic=self.clinic, full_name="Ana", phone="1155500001")
        species = Species.objects.create(clinic=self.clinic, name="Perro")
        pet1 = Pet.objects.create(
            clinic=self.clinic, record_number="HC-10", owner=owner, name="Rex", species=species
        )
        pet2 = Pet.objects.create(
            clinic=self.clinic, record_number="HC-11", owner=owner, name="Lola", species=species
        )

        # Normal appointment fills 09:00-09:30
        self.client.force_authenticate(self.reception)
        normal = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(pet1.id),
                "veterinarian_id": str(self.vet1.id),
                "day": monday.isoformat(),
                "start_local": "09:00",
                "end_local": "09:30",
                "reason": "Control",
            },
            format="json",
        )
        self.assertEqual(normal.status_code, 201, normal.data)
        self.assertIsNone(normal.data["waiting_since"])

        # Transitioning to waiting stamps waiting_since automatically
        moved = self.client.patch(
            f"/api/appointments/{normal.data['id']}/", {"status": "waiting"}, format="json"
        )
        self.assertEqual(moved.status_code, 200, moved.data)
        self.assertIsNotNone(moved.data["waiting_since"])

        # Overbooking for pet2 in the EXACT same 09:00-09:30 slot succeeds and starts waiting clock
        over = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(pet2.id),
                "veterinarian_id": str(self.vet1.id),
                "day": monday.isoformat(),
                "start_local": "09:00",
                "end_local": "09:30",
                "reason": "Urgencia leve",
                "is_overbooking": True,
                "status": "waiting",
            },
            format="json",
        )
        self.assertEqual(over.status_code, 201, over.data)
        self.assertTrue(over.data["is_overbooking"])
        self.assertIsNotNone(over.data["waiting_since"])

        # Same pet2 cannot be double-booked even with is_overbooking=True
        dup_pet = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(pet2.id),
                "veterinarian_id": str(self.vet1.id),
                "day": monday.isoformat(),
                "start_local": "09:00",
                "end_local": "09:30",
                "reason": "Duplicado",
                "is_overbooking": True,
            },
            format="json",
        )
        self.assertEqual(dup_pet.status_code, 400)

        # Vet can register own overbooking, but NOT another vet's overbooking
        self.client.force_authenticate(self.vet1_user)
        vet_other = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(pet2.id),
                "veterinarian_id": str(self.vet2.id),
                "day": monday.isoformat(),
                "start_local": "10:00",
                "end_local": "10:30",
                "reason": "Otro vete",
                "is_overbooking": True,
                "status": "waiting",
            },
            format="json",
        )
        self.assertEqual(vet_other.status_code, 403)
        vet_own = self.client.post(
            "/api/appointments/",
            {
                "pet_id": str(pet2.id),
                "veterinarian_id": str(self.vet1.id),
                "day": monday.isoformat(),
                "start_local": "10:00",
                "end_local": "10:30",
                "reason": "Sobreturno directo",
                "is_overbooking": True,
                "status": "waiting",
            },
            format="json",
        )
        self.assertEqual(vet_own.status_code, 201, vet_own.data)
        self.assertTrue(vet_own.data["is_overbooking"])
