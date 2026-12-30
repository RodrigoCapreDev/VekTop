from datetime import date
from uuid import UUID, uuid5

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from clinics.models import Clinic
from patients.models import Owner, Pet, Species


CLIENTS = {
    "01": "Lucía Montes",
    "02": "Bruno Vera",
    "03": "Carla Ríos",
    "04": "Andrés Prado",
}

# Mantener los códigos estables para reconocer las altas aunque se edite la ficha.
PETS = [
    ("01", "01", "Mora", "Perro", "female", "2021-03-12", "15.30", True),
    ("02", "01", "Copito", "Gato", "male", "2023-08-20", "4.20", True),
    ("03", "02", "Tango", "Perro", "male", "2020-11-03", "24.70", False),
    ("04", "03", "Frida", "Gato", "female", "2022-05-17", "3.80", True),
    ("05", "04", "Pipa", "Perro", "female", "2024-01-24", "8.60", None),
    ("06", "04", "Olmo", "Gato", "male", "2019-07-09", "5.10", True),
]


class Command(BaseCommand):
    help = "Previsualiza o agrega clientes y pacientes ficticios a una clínica existente."

    def add_arguments(self, parser):
        target = parser.add_mutually_exclusive_group(required=True)
        target.add_argument("--list", action="store_true", dest="list_clinics")
        target.add_argument("--clinic-id", type=UUID)
        parser.add_argument("--apply", action="store_true", help="Confirmar la carga.")

    @transaction.atomic
    def handle(self, *args, **options):
        clinics = Clinic.objects.filter(active=True)
        if options["list_clinics"]:
            if options["apply"]:
                raise CommandError("Para confirmar la carga, indicá --clinic-id.")
            for clinic in clinics.order_by("name"):
                self.stdout.write(f"{clinic.id}  {clinic.name}")
            return

        apply = options["apply"]
        if apply:
            clinics = clinics.select_for_update()
        try:
            clinic = clinics.get(id=options["clinic_id"])
        except Clinic.DoesNotExist:
            raise CommandError("No existe una clínica activa con ese identificador.")

        self.stdout.write(f"{clinic.name} ({clinic.pk})")
        owners = {}
        added_clients = added_pets = 0
        for code, name in CLIENTS.items():
            pk = uuid5(clinic.id, "vektop-demo-client-" + code)
            owner = Owner.objects.filter(clinic=clinic, pk=pk).first()
            if owner is None:
                added_clients += 1
                owner = Owner(
                    id=pk, clinic=clinic, full_name=f"{name} (Demo)",
                    phone="00000000" + code, email=f"cliente{code}@example.invalid",
                )
                if apply:
                    owner.save(force_insert=True)
            owners[code] = owner

        for code, client, name, species, sex, birth, weight, neutered in PETS:
            pk = uuid5(clinic.id, "vektop-demo-pet-" + code)
            number = "DEMO-" + code
            pets = Pet.objects.filter(clinic=clinic)
            if pets.filter(pk=pk).exists():
                continue
            if pets.filter(record_number=number).exists():
                raise CommandError(f"La ficha {number} ya está en uso. Carga cancelada.")
            if not owners[client].active:
                raise CommandError(f"El cliente de {number} está archivado. Carga cancelada.")
            kind = Species.objects.filter(clinic=clinic, name=species).first()
            if kind and not kind.active:
                raise CommandError(f"La especie {species} está inactiva. Carga cancelada.")
            self.stdout.write(f"{number}  {name}  ·  {species}")
            added_pets += 1
            if apply:
                if not kind:
                    kind = Species.objects.create(clinic=clinic, name=species)
                Pet.objects.create(
                    pk=pk, clinic=clinic, owner=owners[client], record_number=number,
                    name=f"{name} (Demo)", species=kind, sex=sex,
                    birth_date=date.fromisoformat(birth), reference_weight_kg=weight,
                    neutered=neutered, notes="Ficha ficticia de prueba. No contactar.",
                )
        mode = "Altas realizadas" if apply else "Vista previa sin guardar"
        self.stdout.write(f"{mode} · {added_clients} clientes y {added_pets} pacientes")
