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
from surgery.models import SurgeryType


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
            ("admin", "Administración", User.Role.ADMIN, ""),
            ("recepcion", "Camila Méndez", User.Role.RECEPTIONIST, ""),
            ("valeria", "Valeria Gómez", User.Role.VETERINARIAN, "Clínica médica"),
            ("tomas", "Tomás Alarcón", User.Role.VETERINARIAN, "Cirugía"),
            ("sofia", "Sofía Roldán", User.Role.VETERINARIAN, "Diagnóstico"),
        ]
        vets = []
        for username, name, role, specialty in team:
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
                    defaults={
                        "license": "DEMO-" + username,
                        "jurisdiction": "CABA",
                        "specialty": specialty,
                    },
                )
                if not vet.specialty and specialty:
                    vet.specialty = specialty
                    vet.save(update_fields=["specialty", "updated_at"])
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
        surgery_room, created = Room.objects.get_or_create(
            clinic=clinic,
            branch=branch,
            name="Quirófano 1",
            defaults={"kind": "surgery"},
        )
        if created and len(vets) > 1:
            Shift.objects.create(
                clinic=clinic,
                room=surgery_room,
                veterinarian=vets[1],
                weekday=6,
                start_local="09:00",
                end_local="13:00",
                valid_from=timezone.localdate(),
                slot_minutes=60,
            )
        for code, name in [
            ("EST", "Esterilización"),
            ("DENT", "Limpieza dental con anestesia"),
            ("TEJ", "Cirugía de tejidos blandos"),
            ("TRAU", "Traumatología"),
        ]:
            SurgeryType.objects.get_or_create(
                clinic=clinic, code=code, defaults={"name": name}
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
