from uuid import UUID

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from patients.deceased import backfill_deceased_pets
from patients.models import Pet


class Command(BaseCommand):
    help = "Convierte pacientes migrados con 'Fallecido: DD/MM/AAAA' en notas al campo deceased_on."

    def add_arguments(self, parser):
        parser.add_argument(
            "--clinic-id",
            dest="clinic_id",
            default="",
            help="Limita la conversión a una clínica específica (UUID).",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Simula el proceso y muestra cuántos registros se actualizarían sin modificar la base.",
        )

    def handle(self, *args, **options):
        clinic_id = None
        raw_clinic = (options.get("clinic_id") or "").strip()
        if raw_clinic:
            try:
                clinic_id = UUID(raw_clinic)
            except ValueError as exc:
                raise CommandError("clinic-id inválido (debe ser un UUID).") from exc

        dry_run = bool(options.get("dry_run"))
        with transaction.atomic():
            count = backfill_deceased_pets(Pet, clinic_id=clinic_id, dry_run=dry_run)

        if dry_run:
            self.stdout.write(
                f"Vista previa: se actualizarían {count} pacientes con fecha de fallecimiento desde notas."
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Listo: {count} pacientes actualizados con fecha de fallecimiento (deceased_on)."
                )
            )
