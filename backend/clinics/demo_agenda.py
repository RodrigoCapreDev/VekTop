from datetime import datetime, time, timedelta
from unicodedata import normalize
from uuid import uuid5
from zoneinfo import ZoneInfo

from django.core.management.base import CommandError
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.models import User, Veterinarian
from appointments.models import Appointment, Room, Shift
from appointments.serializers import resolve_booking_slot
from patients.models import Breed, Pet
from .models import Branch


EXTRA_CLIENTS = {
    "05": "Natalia Ferrer", "06": "Matías Acosta", "07": "Paula Sosa",
    "08": "Gonzalo Méndez", "09": "Julieta Costa", "10": "Diego Benítez",
}
EXTRA_PETS = [
    ("07", "05", "Rocco", "Perro", "male", "2018-10-21", "30.40", True),
    ("08", "06", "Miel", "Gato", "female", "2024-04-11", "3.70", True),
    ("09", "07", "Ciro", "Perro", "male", "2022-09-30", "11.20", False),
    ("10", "08", "Lola", "Perro", "female", "2023-03-05", "6.10", True),
    ("11", "09", "Salem", "Gato", "male", "2021-02-14", "4.90", True),
    ("12", "10", "Uma", "Perro", "female", "2025-01-08", "19.30", False),
]

# Raza, pelaje, observación de recepción y motivo del turno.
DETAILS = {
    "01": ("Mestiza", "Negro con pecho blanco", "Responde mejor si entra con Lucía.", "Control anual y revisión del carnet"),
    "02": ("Común europeo", "Blanco", "Viene en transportadora rígida.", "Control de peso"),
    "03": ("Border collie", "Negro y blanco", "Se inquieta con otros perros.", "Revisión por molestia en la pata derecha"),
    "04": ("Siamés", "Crema con máscara marrón", "Prefiere esperar en un lugar tranquilo.", "Consulta por rascado de orejas"),
    "05": ("Caniche", "Apricot", "Su familia trae el carnet anterior.", "Revisión de piel y pelaje"),
    "06": ("Común europeo", "Atigrado gris", "Traen estudios de la consulta anterior.", "Chequeo de paciente senior"),
    "07": ("Labrador", "Chocolate", "Prefiere ingresar por la rampa.", "Control de movilidad"),
    "08": ("Común europeo", "Carey", "Convive con otros dos gatos.", "Consulta de adaptación al nuevo hogar"),
    "09": ("Beagle", "Tricolor", "Traen fotos de la evolución.", "Control dermatológico"),
    "10": ("Dachshund", "Canela", "Suele venir con Gonzalo.", "Revisión odontológica"),
    "11": ("Común europeo", "Negro", "Primera visita a esta sede.", "Consulta por cambio de apetito"),
    "12": ("Mestiza", "Blanco y marrón", "Rescatada recientemente.", "Primera consulta y plan preventivo"),
}


def enrich(clinic, owners, clients, entries):
    for code, owner in owners.items():
        if not owner.active:
            continue
        previous = (owner.full_name, owner.phone, owner.email)
        if owner.full_name == clients[code] + " (Demo)":
            owner.full_name = clients[code]
        if owner.phone == "00000000" + code:
            owner.phone = "+54 11 0000-12" + code
        if owner.email == f"cliente{code}@example.invalid":
            address = normalize("NFD", clients[code].lower()).encode("ascii", "ignore").decode()
            owner.email = address.replace(" ", ".") + "@example.invalid"
        if previous == (owner.full_name, owner.phone, owner.email):
            continue
        owner.save(update_fields=["full_name", "phone", "email"])

    patients = {}
    for code, client, name, species, *_ in entries:
        pet = Pet.objects.select_related("species").get(
            clinic=clinic, pk=uuid5(clinic.id, "vektop-demo-pet-" + code)
        )
        if not pet.active or not owners[client].active or pet.owner_id != owners[client].id:
            continue
        if pet.species.name != species:
            continue
        breed, color, note, reason = DETAILS[code]
        previous = (pet.name, pet.breed_id, pet.coat_color, pet.notes)
        if pet.name == name + " (Demo)":
            pet.name = name
        if not pet.breed_id:
            kind, _ = Breed.objects.get_or_create(clinic=clinic, species=pet.species, name=breed)
            if kind.active:
                pet.breed = kind
        if not pet.coat_color:
            pet.coat_color = color
        if pet.notes == "Ficha ficticia de prueba. No contactar.":
            pet.notes = note
        if previous != (pet.name, pet.breed_id, pet.coat_color, pet.notes):
            pet.save(update_fields=["name", "breed", "coat_color", "notes"])
        patients[code] = (pet, reason)
    return patients


def demo_shifts(clinic, branch, today):
    room, created = Room.objects.get_or_create(
        clinic=clinic, branch=branch, name="Consultorio Norte", defaults={"kind": "consultation"}
    )
    if not created and (not room.active or room.kind != "consultation"):
        raise CommandError("Revisá la configuración del Consultorio Norte.")
    for index, (name, start, end) in enumerate([
        ("Dra. Mariana Torres", 8, 13), ("Dr. Nicolás Molina", 14, 19),
    ]):
        # Sin contraseña utilizable ni acceso nuevo a la aplicación.
        user = User.objects.create_user(
            f"agenda-{index}-{clinic.pk}@example.invalid", clinic=clinic,
            full_name=name, role=User.Role.VETERINARIAN,
        )
        vet = Veterinarian.objects.create(
            clinic=clinic, user=user, license=f"DEMO-AGENDA-{index}",
            jurisdiction="CABA", specialty="Clínica general",
        )
        for weekday in range(1, 8):
            Shift.objects.create(
                clinic=clinic, room=room, veterinarian=vet, weekday=weekday,
                start_local=time(start), end_local=time(end), valid_from=today,
            )


def populate_agenda(clinic, owners, clients, entries, report):
    try:
        branch = Branch.objects.get(clinic=clinic, active=True)
    except (Branch.DoesNotExist, Branch.MultipleObjectsReturned):
        raise CommandError("Se necesita una única sede activa.")
    actor = User.objects.filter(
        clinic=clinic, is_active=True, role__in=["admin", "receptionist"]
    ).order_by("id").first()
    if not actor:
        raise CommandError("Se necesita un usuario activo de administración o recepción.")
    patients = enrich(clinic, owners, clients, entries)
    tz = ZoneInfo(clinic.timezone)
    now = timezone.now().astimezone(tz)
    today = now.date()
    shifts = Shift.objects.filter(clinic=clinic, room__branch=branch)
    if not shifts.exists():
        report("Agenda vacía · Consultorio Norte y dos profesionales sin contraseña, de lunes a domingo.")
        demo_shifts(clinic, branch, today)
    shifts = shifts.filter(
        room__active=True, room__kind="consultation", veterinarian__active=True,
        veterinarian__user__is_active=True,
    ).select_related("room", "veterinarian__user").order_by("start_local", "room__name", "id")
    report(f"Pacientes de prueba disponibles: {len(patients)}")
    created = 0
    days = 0
    for offset in range(14):
        day = today + timedelta(days=offset)
        rows = list(shifts.filter(weekday=day.isoweekday(), valid_from__lte=day).filter(
            Q(valid_to__isnull=True) | Q(valid_to__gte=day)
        ))
        if not rows:
            continue
        count = 6 if days == 0 else 3
        for index in range(count):
            code = f"{(today.toordinal() * 3 + (0, 6, 9)[days] + index) % 12 + 1:02}"
            pk = uuid5(clinic.pk, f"agenda-{day}-{index}")
            if code not in patients or Appointment.objects.filter(clinic=clinic, pk=pk).exists():
                continue
            pet, reason = patients[code]
            first = index % len(rows)
            for row in rows[first:] + rows[:first]:
                start = datetime.combine(day, row.start_local)
                limit = datetime.combine(day, row.end_local)
                duration = timedelta(minutes=row.slot_minutes)
                slots = (limit - start) // duration
                for n in range(slots):
                    candidate = start + duration * ((index * slots // count + n) % slots)
                    try:
                        room, begin, end = resolve_booking_slot(
                            clinic=clinic, branch=branch, veterinarian=row.veterinarian,
                            day=day, start_local=candidate.time(), end_local=(candidate + duration).time(),
                            pet=pet, room=row.room,
                        )
                    except ValidationError:
                        continue
                    status = "confirmed" if index % 2 else "pending"
                    if index == 5:
                        status = "cancelled"
                    elif end <= now:
                        status = "attended"
                    elif begin <= now + timedelta(minutes=15):
                        status = "waiting"
                    appt = Appointment.objects.create(
                        id=pk, clinic=clinic, room=room, veterinarian=row.veterinarian,
                        starts_at=begin, ends_at=end, pet=pet, owner=pet.owner, created_by=actor,
                        status=status, reason=reason,
                    )
                    report(f"{begin:%d/%m %H:%M} · {pet.name} · {row.veterinarian.user.full_name} · {appt.get_status_display()}")
                    created += 1
                    break
                else:
                    continue
                break
        days += 1
        if days == 3:
            break
    if not days:
        raise CommandError("No hay horarios de consulta vigentes en los próximos 14 días.")
    report(f"Turnos nuevos: {created}. Se omiten los ya cargados y los horarios sin lugar.")
