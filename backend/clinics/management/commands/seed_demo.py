from secrets import token_urlsafe
from uuid import UUID

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.models import User, Veterinarian
from appointments.models import Room, Shift
from clinics.models import Clinic, Branch
from patients.models import Owner, Pet, Species


class Command(BaseCommand):
    help = "Crea una única clínica de demostración en una base de desarrollo."

    def handle(self, *args, **options):
        if (
            settings.PRODUCTION
            or not settings.DEBUG
            or settings.DATABASES["default"]["ENGINE"] != "django.db.backends.postgresql"
        ):
            raise CommandError("Solo se permite en PostgreSQL de desarrollo con DEBUG activo.")
        credentials = self.populate()
        if not credentials:
            self.stdout.write("Los usuarios ya existen. No se cambiaron contraseñas.")
        for email, password in credentials:
            self.stdout.write(f"{email}  {password}")

    @transaction.atomic
    def populate(self):
        fixture_id = UUID("4d2cb6de-5555-4c0d-acc1-c7ed13e712cf")
        if Clinic.objects.exclude(pk=fixture_id).exists():
            raise CommandError("Ya existe otra clínica. No se modificó la base.")
        clinic, _ = Clinic.objects.get_or_create(
            pk=fixture_id, defaults={"name": "Veterinaria San Roque"}
        )
        branch, _ = Branch.objects.get_or_create(
            clinic=clinic,
            name="Principal",
            defaults={"address": "Av. Santa Fe 4100, CABA", "phone": "+54 11 5550 1100"},
        )
        credentials = []
        team = [
            ("admin", "Administración", User.Role.ADMIN),
            ("recepcion", "Camila Méndez", User.Role.RECEPTIONIST),
            ("valeria", "Valeria Gómez", User.Role.VETERINARIAN),
            ("tomas", "Tomás Alarcón", User.Role.VETERINARIAN),
            ("sofia", "Sofía Roldán", User.Role.VETERINARIAN),
        ]
        vets = []
        for username, name, role in team:
            email = username + "@sanroque.example"
            user = User.objects.filter(clinic=clinic, email=email).first()
            if user is None:
                password = token_urlsafe(18)
                user = User.objects.create_user(
                    email, password, clinic=clinic, full_name=name, role=role
                )
                credentials.append((email, password))
            if role == User.Role.VETERINARIAN:
                vet, _ = Veterinarian.objects.get_or_create(
                    clinic=clinic,
                    user=user,
                    defaults={"license": "DEMO-" + username, "jurisdiction": "CABA"},
                )
                vets.append(vet)
        for i, name in enumerate(["Consultorio 1", "Consultorio 2", "Ecografía"]):
            room, created = Room.objects.get_or_create(
                clinic=clinic,
                branch=branch,
                name=name,
                defaults={"kind": "diagnostic" if i == 2 else "consultation"},
            )
            if created:
                for day in range(1, 6):
                    for start, end, vet in [
                        ("08:00", "13:00", vets[i]),
                        ("14:00", "19:00", vets[[1, 0, 2][i]]),
                    ]:
                        Shift.objects.create(
                            clinic=clinic,
                            room=room,
                            veterinarian=vet,
                            weekday=day,
                            start_local=start,
                            end_local=end,
                            valid_from=timezone.localdate(),
                            slot_minutes=30,
                        )
        for number, pet, species, tutor in [
            ("HC-1084", "Milo", "Perro", "Lucía Fernández"),
            ("HC-1085", "Luna", "Gato", "Martín Gómez"),
        ]:
            if Pet.objects.filter(clinic=clinic, record_number=number).exists():
                continue
            kind, _ = Species.objects.get_or_create(clinic=clinic, name=species)
            owner = Owner.objects.create(
                clinic=clinic, full_name=tutor, phone="+54 11 5550 " + number[-4:]
            )
            Pet.objects.create(
                clinic=clinic, owner=owner, species=kind, name=pet, record_number=number
            )
        return credentials
