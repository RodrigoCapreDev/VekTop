"""Small, repeatable examples for a designated fictional clinic."""
from datetime import datetime, time, timedelta
from uuid import UUID, uuid5
from zoneinfo import ZoneInfo

from django.core.management.base import CommandError
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from accounts.models import User, Veterinarian
from appointments.models import Appointment, Room, Shift
from appointments.serializers import resolve_booking_slot
from billing.models import Allocation, CashRegister, CashSession, OrderLine, Payment, ServiceOrder
from catalog.models import Item
from clinical.models import ClinicalNote, Encounter
from patients.models import Pet, Vaccination, Vaccine
from surgery.models import Surgery, SurgeryType
from .demo_agenda import demo_shifts
from .models import Branch

SAN_ROQUE = UUID("4d2cb6de-5555-4c0d-acc1-c7ed13e712cf")


def local_patients(clinic):
    names = ["Milo", "Luna", "Nina", "Rocco", "Toby", "Simón", "Kira", "Olivia"]
    pets = Pet.objects.filter(
        clinic=clinic, active=True, owner__active=True, owner__email__endswith="@example.com", name__in=names
    ).select_related("owner")
    return sorted(pets, key=lambda pet: names.index(pet.name))


def surgery_schedule(clinic, branch, today):
    if Shift.objects.filter(clinic=clinic, room__branch=branch, room__kind="surgery").exists():
        return
    user = User.objects.create_user(
        f"cirugia-{clinic.pk}@example.invalid", clinic=clinic, full_name="Dra. Julia Paz", role="veterinarian"
    )
    vet = Veterinarian.objects.create(
        clinic=clinic, user=user, license="DEMO-QX", jurisdiction="CABA", specialty="Cirugía"
    )
    room = Room.objects.create(clinic=clinic, branch=branch, kind="surgery", name="Quirófano Demo")
    for weekday in range(1, 8):
        Shift.objects.create(
            clinic=clinic, room=room, veterinarian=vet, weekday=weekday,
            start_local=time(10), end_local=time(13), valid_from=today, slot_minutes=60,
        )


def book(clinic, branch, actor, pets, today, kind, status, reason, key, report):
    pk = uuid5(clinic.pk, f"demo-{key}-{today}")
    existing = Appointment.objects.filter(pk=pk, clinic=clinic).first()
    if existing:
        if (kind == "surgery" and existing.room.kind == kind and existing.status in ("pending", "confirmed")
                and not Surgery.objects.filter(appointment=existing).exists()):
            report("Quirófano · se completa la reserva de prueba existente.")
            return existing
        return
    shifts = Shift.objects.filter(
        clinic=clinic, room__branch=branch, room__kind=kind, room__active=True,
        veterinarian__active=True, veterinarian__user__is_active=True,
    ).select_related("room", "veterinarian").order_by("start_local", "room__name")
    for offset in range(7):
        day = today + timedelta(days=offset)
        rows = shifts.filter(weekday=day.isoweekday(), valid_from__lte=day).filter(
            Q(valid_to__isnull=True) | Q(valid_to__gte=day)
        )
        start = datetime.combine(day, time.min, ZoneInfo(clinic.timezone))
        daily = Appointment.objects.filter(clinic=clinic, starts_at__gte=start, starts_at__lt=start + timedelta(days=1))
        if kind == "surgery" and daily.filter(surgery__isnull=False, room__active=True, room__branch=branch).exists():
            report(f"Quirófano · ya hay una cirugía el {day:%d/%m}.")
            return
        if kind != "surgery" and daily.filter(room__kind=kind).count() >= 4:
            return
        if status == "waiting" and daily.filter(status="waiting").exists():
            return
        used = set(daily.values_list("pet_id", flat=True))
        candidates = []
        for row in rows:
            cursor = datetime.combine(day, row.start_local, start.tzinfo)
            duration = timedelta(minutes=row.slot_minutes)
            while cursor + duration <= datetime.combine(day, row.end_local, start.tzinfo):
                candidates.append((cursor, duration, row))
                cursor += duration
        now = timezone.now()
        candidates.sort(key=lambda slot: (slot[0] + slot[1] <= now, abs(slot[0] - now)))
        for cursor, duration, row in candidates:
            for pet in sorted(pets, key=lambda p: p.pk in used):
                if kind != "surgery" and pet.pk in used:
                    continue
                try:
                    room, begin, end = resolve_booking_slot(
                        clinic=clinic, branch=branch, veterinarian=row.veterinarian, pet=pet,
                        day=day, room=row.room, start_local=cursor.time(), end_local=(cursor + duration).time(),
                    )
                except ValidationError:
                    continue
                appt = Appointment.objects.create(
                    pk=pk, clinic=clinic, pet=pet, owner=pet.owner, created_by=actor,
                    room=room, veterinarian=row.veterinarian, starts_at=begin, ends_at=end,
                    status="confirmed" if offset and status == "waiting" else status, reason=reason,
                )
                report(f"{begin:%d/%m %H:%M} · {pet.name} · {reason}")
                return appt
    report(f"Sin horario disponible para {reason}.")


def sample_vaccination(clinic, pet, actor, today, report):
    if not Vaccination.objects.filter(clinic=clinic, pet=pet).exists():
        vaccine, _ = Vaccine.objects.get_or_create(clinic=clinic, name="Antirrábica")
        Vaccination.objects.create(
            clinic=clinic, pet=pet, vaccine=vaccine, administered_on=today - timedelta(days=30),
            source="reported", recorded_by=actor, lot="DEMO-01",
        )
        report(f"Carnet de {pet.name} · una dosis informada.")


def complete_demo(clinic, pets, report):
    if not pets:
        raise CommandError("No hay pacientes de demostración activos.")
    try:
        branch = Branch.objects.get(clinic=clinic, active=True)
    except (Branch.DoesNotExist, Branch.MultipleObjectsReturned):
        raise CommandError("Se necesita una única sede activa.")
    actor = User.objects.filter(clinic=clinic, is_active=True, role__in=["admin", "receptionist"]).order_by("role").first()
    if not actor:
        raise CommandError("Se necesita una cuenta activa de administración o recepción.")
    now = timezone.now().astimezone(ZoneInfo(clinic.timezone))
    today = now.date()
    if not Shift.objects.filter(clinic=clinic, room__branch=branch, room__kind="consultation").exists():
        demo_shifts(clinic, branch, today)
    surgery_schedule(clinic, branch, today)
    midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
    appointments = Appointment.objects.filter(clinic=clinic, starts_at__gte=midnight, starts_at__lt=midnight + timedelta(days=1))
    book(clinic, branch, actor, pets, today, "consultation", "waiting", "Control de peso", "waiting", report)
    if appointments.filter(room__kind="consultation").count() < 2:
        book(clinic, branch, actor, pets, today, "consultation", "confirmed", "Revisión anual", "checkup", report)
    surgery = book(clinic, branch, actor, pets[::-1], today, "surgery", "pending", "Limpieza dental", "dental", report)
    if surgery:
        procedure, _ = SurgeryType.objects.get_or_create(clinic=clinic, code="DENT", defaults={"name": "Limpieza dental"})
        Surgery.objects.create(clinic=clinic, appointment=surgery, surgery_type=procedure)

    pet = pets[0]
    sample_vaccination(clinic, pet, actor, today, report)

    if clinic.pk != SAN_ROQUE or not ServiceOrder.objects.filter(clinic=clinic).exists():
        sample_billing(clinic, branch, actor, pet, now, report)
    sample_followup(clinic, branch, actor, pets[1] if len(pets) > 1 else pet, now, report)
    report(
        f"Resumen {today:%d/%m/%Y} · "
        f"cirugías de hoy: {appointments.filter(surgery__isnull=False, room__branch=branch, room__active=True).count()} · "
        f"comandas: {ServiceOrder.objects.filter(clinic=clinic).count()} · "
        f"cobros de hoy: {Payment.objects.filter(clinic=clinic, paid_at__gte=midnight, paid_at__lt=midnight + timedelta(days=1)).count()} · "
        f"cajas abiertas: {CashSession.objects.filter(clinic=clinic, status='open').count()}"
    )


def sample_followup(clinic, branch, actor, pet, now, report):
    visit_id = uuid5(clinic.pk, "demo-consulta-control")
    if ServiceOrder.objects.filter(clinic=clinic, encounter_id=visit_id).exists():
        return
    item = Item.objects.filter(clinic=clinic, code__in=["CON-GEN", "DEMO-CON"], active=True).order_by("code").first()
    shift = Shift.objects.filter(
        clinic=clinic, room__branch=branch, room__kind="consultation", room__active=True,
        veterinarian__active=True, veterinarian__user__is_active=True,
    ).order_by("room__name", "weekday", "start_local").first()
    if not item or not shift:
        report("Se omitió la comanda de control por falta de un servicio o consultorio activo.")
        return
    visit, created = Encounter.objects.get_or_create(
        pk=visit_id, clinic=clinic,
        defaults=dict(
            pet=pet, owner=pet.owner, veterinarian=shift.veterinarian, room=shift.room, kind="consultation",
            opened_at=now - timedelta(minutes=30), closed_at=now, status="closed",
        ),
    )
    if created:
        ClinicalNote.objects.create(
            clinic=clinic, encounter=visit, author=visit.veterinarian, signed_at=now,
            reason="Seguimiento de peso", weight_kg=pet.reference_weight_kg,
            history="El tutor trajo el registro de las últimas semanas.",
            treatment="Entregar la planilla de seguimiento y coordinar el próximo control.",
        )
    order = ServiceOrder.objects.create(clinic=clinic, owner=visit.owner, encounter=visit)
    OrderLine.objects.create(
        clinic=clinic, order=order, item=item, description=item.name,
        quantity=1, unit_price=item.current_price, added_by=actor,
    )
    report(f"Caja · nueva comanda de {visit.pet.name} con nota firmada, pendiente de cobro.")


def sample_billing(clinic, branch, actor, pet, now, report):
    today = now.date()
    examples = [
        ("DEMO-CON", "Consulta general", "service", "consultation", "consulta", 22000),
        ("DEMO-INS", "Gasas", "supply", "medical_supply", "paquete", 2500),
        ("DEMO-PRO", "Collar", "product", "pet_shop", "unidad", 8500),
    ]
    for code, name, kind, category, unit, price in examples:
        Item.objects.get_or_create(clinic=clinic, code=code, defaults=dict(
            name=name, kind=kind, category=category, unit=unit, current_price=price,
        ))
    visit_id = uuid5(clinic.pk, "demo-consulta")
    shift = Shift.objects.filter(
        clinic=clinic, room__branch=branch, room__kind="consultation", room__active=True,
        veterinarian__active=True, veterinarian__user__is_active=True,
    ).first()
    if not shift:
        raise CommandError("Se necesita un consultorio con un profesional activo.")
    visit, created = Encounter.objects.get_or_create(
        pk=visit_id, clinic=clinic,
        defaults=dict(
            pet=pet, owner=pet.owner, veterinarian=shift.veterinarian, room=shift.room, kind="consultation",
            opened_at=now - timedelta(days=2, minutes=30), closed_at=now - timedelta(days=2), status="closed",
        ),
    )
    if created:
        ClinicalNote.objects.create(
            clinic=clinic, encounter=visit, author=shift.veterinarian, reason="Control general",
            weight_kg=pet.reference_weight_kg, history="Visita de rutina.", signed_at=visit.closed_at,
        )
        report(f"Historia de {pet.name} · consulta de control.")
    item = Item.objects.get(clinic=clinic, code="DEMO-CON")
    order, created = ServiceOrder.objects.get_or_create(
        clinic=clinic, encounter=visit, defaults={"owner": visit.owner}
    )
    if created:
        OrderLine.objects.create(
            clinic=clinic, order=order, item=item, description=item.name,
            quantity=1, unit_price=item.current_price, added_by=actor,
        )
        report("Caja · una comanda de consulta.")
    if Payment.objects.filter(clinic=clinic).exists() or order.status != "open":
        return
    lines = OrderLine.objects.filter(order=order)
    if lines.count() != 1 or not lines.filter(item=item, quantity=1, unit_price__gt=0).exists():
        return
    sessions = CashSession.objects.filter(clinic=clinic)
    if not sessions.exists():
        CashSession.objects.create(
            register=CashRegister.objects.get_or_create(clinic=clinic, branch=branch, name="Principal")[0],
            clinic=clinic, branch=branch, business_date=today, opened_by=actor,
            opened_at=now, opening_notes="Caja de demostración",
        )
    elif not sessions.filter(branch=branch, business_date=today, status="open", opening_notes="Caja de demostración").exists():
        report("Se conserva la caja existente sin sumar cobros ficticios.")
        return
    payment = Payment.objects.create(
        clinic=clinic, owner=order.owner, received_by=actor, kind="payment", paid_at=now,
        method="Efectivo", amount=lines.get().unit_price / 2, reference="DEMO",
    )
    Allocation.objects.create(clinic=clinic, payment=payment, order=order, amount=payment.amount, applied_at=now)
    report("Caja de prueba · un cobro parcial en efectivo.")
