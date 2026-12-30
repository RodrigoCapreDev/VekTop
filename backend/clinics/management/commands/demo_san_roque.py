from io import StringIO

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q

from clinics.demo_complete import SAN_ROQUE
from clinics.models import Clinic


class Command(BaseCommand):
    help = "Completa la demo de San Roque. En desarrollo también puede iniciar una base vacía."

    def add_arguments(self, parser):
        parser.add_argument("--preview", action="store_true", help="Simular la carga sin guardar cambios.")

    @transaction.atomic
    def handle(self, *args, **options):
        preview = options["preview"]
        initial = StringIO()
        if settings.DEBUG and not settings.PRODUCTION and not Clinic.objects.exists():
            call_command("seed_demo", stdout=initial)

        names = Q(name__iexact="Veterinaria San Roque") | Q(name__iexact="San Roque")
        matches = Clinic.objects.select_for_update().filter(names | Q(pk=SAN_ROQUE))
        try:
            clinic = matches.get()
        except Clinic.DoesNotExist:
            raise CommandError("No se encontró San Roque. No se cargó ninguna clínica.")
        except Clinic.MultipleObjectsReturned:
            raise CommandError("Hay varias coincidencias de San Roque. Carga cancelada.")
        if not clinic.active or clinic.name.lower() not in ("san roque", "veterinaria san roque"):
            raise CommandError("Revisá el nombre y el estado de la demo de San Roque.")

        call_command("seed_demo_patients", "--clinic-id", str(clinic.pk), "--complete",
                     apply=not preview, stdout=self.stdout)
        if preview:
            transaction.set_rollback(True)
        elif initial.tell():
            self.stdout.write(initial.getvalue())
