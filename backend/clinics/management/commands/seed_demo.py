from datetime import datetime, time, timedelta
from decimal import Decimal
from secrets import token_urlsafe
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import BigIntegerField, Max
from django.db.models.functions import Cast, Substr
from django.utils import timezone

from accounts.models import User, Veterinarian
from appointments.models import Appointment, Room, Shift
from billing.models import (
    Allocation,
    CashMovement,
    CashRegister, CashSession,
    InternalDocument,
    OrderLine,
    Payment,
    ServiceOrder,
)
from catalog.models import Estimate, EstimateLine, Item
from clinical.models import ClinicalNote, Encounter
from clinics.demo_complete import SAN_ROQUE, sample_followup, sample_vaccination
from clinics.models import Branch, Clinic
from patients.models import Breed, Owner, Pet, Species
from surgery.models import PreOp, Surgery, SurgeryReport, SurgeryType


def next_workday(start_day, skip=0):
    day = start_day
    while day.isoweekday() == 7:
        day += timedelta(days=1)
    for _ in range(skip):
        day += timedelta(days=1)
        while day.isoweekday() == 7:
            day += timedelta(days=1)
    return day


class Command(BaseCommand):
    help = "Crea una única clínica de demostración completa en una base de desarrollo."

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
        fixture_id = SAN_ROQUE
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
        tz = ZoneInfo(clinic.timezone)
        today = timezone.now().astimezone(tz).date()
        workday0 = next_workday(today, 0)
        workday1 = next_workday(today, 1)

        credentials = []
        team = [
            ("admin", "Administración", User.Role.ADMIN, ""),
            ("recepcion", "Camila Méndez", User.Role.RECEPTIONIST, ""),
            ("valeria", "Dra. Valeria Gómez", User.Role.VETERINARIAN, "Clínica médica"),
            ("tomas", "Dr. Tomás Alarcón", User.Role.VETERINARIAN, "Cirugía"),
            ("sofia", "Dra. Sofía Roldán", User.Role.VETERINARIAN, "Diagnóstico por imágenes"),
            ("martin", "Dr. Martín Díaz", User.Role.VETERINARIAN, "Cirugía y Traumatología"),
        ]
        users = {}
        vets = {}
        for username, name, role, specialty in team:
            email = username + "@sanroque.example"
            user = User.objects.filter(clinic=clinic, email=email).first()
            if user is None:
                password = token_urlsafe(18)
                user = User.objects.create_user(
                    email, password, clinic=clinic, full_name=name, role=role
                )
                credentials.append((email, password))
            users[username] = user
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
                vets[username] = vet

        vet_list = [vets["valeria"], vets["tomas"], vets["sofia"]]
        rooms = {}
        for i, name in enumerate(["Consultorio 1", "Consultorio 2", "Ecografía"]):
            room, created = Room.objects.get_or_create(
                clinic=clinic,
                branch=branch,
                name=name,
                defaults={"kind": "diagnostic" if i == 2 else "consultation"},
            )
            rooms[name] = room
            if created:
                for day in range(1, 6):
                    for start, end, vet in [
                        ("08:00", "13:00", vet_list[i]),
                        ("14:00", "19:00", vet_list[[1, 0, 2][i]]),
                    ]:
                        Shift.objects.create(
                            clinic=clinic,
                            room=room,
                            veterinarian=vet,
                            weekday=day,
                            start_local=start,
                            end_local=end,
                            valid_from=today,
                            slot_minutes=30,
                        )

        surgery_room, _ = Room.objects.get_or_create(
            clinic=clinic,
            branch=branch,
            name="Quirófano 1",
            defaults={"kind": "surgery"},
        )
        rooms["Quirófano 1"] = surgery_room
        # Garantizar franjas de quirófano de lunes a sábado para Dr. Martín Díaz.
        for day in range(1, 7):
            has_shift = Shift.objects.filter(
                clinic=clinic,
                room=surgery_room,
                weekday=day,
                valid_to__isnull=True,
                start_local__lt=time(13, 0),
                end_local__gt=time(8, 0),
            ).exists()
            if not has_shift:
                Shift.objects.create(
                    clinic=clinic,
                    room=surgery_room,
                    veterinarian=vets["martin"],
                    weekday=day,
                    start_local=time(8, 0),
                    end_local=time(13, 0),
                    valid_from=today,
                    slot_minutes=60,
                )

        # Catálogo de procedimientos quirúrgicos e ítems.
        surgery_types = {}
        for code, name, price in [
            ("EST", "Esterilización", Decimal("95000.00")),
            ("DENT", "Limpieza dental con anestesia", Decimal("85000.00")),
            ("TEJ", "Cirugía de tejidos blandos", Decimal("120000.00")),
            ("TRAU", "Traumatología", Decimal("165000.00")),
        ]:
            st, _ = SurgeryType.objects.get_or_create(
                clinic=clinic, code=code, defaults={"name": name}
            )
            surgery_types[code] = st
            Item.objects.get_or_create(
                clinic=clinic,
                code=f"QX-{code}",
                defaults={
                    "name": name,
                    "kind": "service",
                    "category": "surgery",
                    "unit": "procedimiento",
                    "current_price": price,
                },
            )
        ins_anest, _ = Item.objects.get_or_create(
            clinic=clinic,
            code="INS-ANEST",
            defaults={
                "name": "Anestesia inhalatoria y monitoreo",
                "kind": "supply",
                "category": "medical_supply",
                "unit": "kit",
                "current_price": Decimal("25000.00"),
            },
        )
        extra_items = {}
        for code, name, kind, category, unit, price in [
            ("CON-GEN", "Consulta clínica general", "service", "consultation", "consulta", Decimal("22000.00")),
            ("MAN-CUR", "Curación y vendaje simple", "service", "procedure", "maniobra", Decimal("14000.00")),
            ("LAB-HEM", "Hemograma completo", "service", "laboratory", "estudio", Decimal("24000.00")),
            ("ECO-ABD", "Ecografía abdominal", "service", "laboratory", "estudio", Decimal("34000.00")),
            ("VAC-ANT", "Vacuna antirrábica anual", "supply", "vaccine", "dosis", Decimal("18000.00")),
            ("MED-PIP", "Pipeta antiparasitaria externa", "product", "pharmacy", "unidad", Decimal("14500.00")),
            ("MED-ANT", "Antiparasitario interno comprimidos", "product", "pharmacy", "caja", Decimal("9800.00")),
            ("MED-CLO", "Shampoo medicado clorhexidina 2 %", "product", "pharmacy", "frasco", Decimal("16500.00")),
            ("ALI-REN", "Alimento terapéutico renal 2 kg", "product", "food", "bolsa", Decimal("32000.00")),
        ]:
            extra_items[code], _ = Item.objects.get_or_create(
                clinic=clinic,
                code=code,
                defaults={
                    "name": name,
                    "kind": kind,
                    "category": category,
                    "unit": unit,
                    "current_price": price,
                },
            )
        for code, name, pct, applies_to, fixed_price in [
            ("DESC-PROD10", "10% OFF en Productos", Decimal("10.00"), "product", Decimal("0.00")),
            ("DESC-SERV10", "10% OFF en Servicios", Decimal("10.00"), "service", Decimal("0.00")),
            ("DESC-TOT10", "10% OFF en toda la venta", Decimal("10.00"), "", Decimal("0.00")),
            ("DESC-BONIF", "Bonificación fija", None, "", Decimal("5000.00")),
        ]:
            extra_items[code], _ = Item.objects.get_or_create(
                clinic=clinic,
                code=code,
                defaults={
                    "name": name,
                    "kind": "discount",
                    "category": "discount",
                    "unit": "descuento",
                    "current_price": fixed_price,
                    "discount_percent": pct,
                    "applies_to_kind": applies_to,
                },
            )

        # Clientes y pacientes realistas (con múltiples mascotas por cliente, clientes de mostrador y alertas).
        species_map = {}
        for sp_name in ("Perro", "Gato"):
            species_map[sp_name], _ = Species.objects.get_or_create(clinic=clinic, name=sp_name)

        owners_data = [
            ("Lucía Fernández", "+54 9 11 5550 1084", "lucia.fernandez@example.com", "34122901"),
            ("Martín Gómez", "+54 9 11 5550 1085", "martin.gomez@example.com", "31884510"),
            ("Diego Salvatierra", "+54 9 11 5550 1086", "diego.salvatierra@example.com", "36910233"),
            ("Carolina Benítez", "+54 9 11 5550 1087", "carolina.benitez@example.com", "35440912"),
            ("Paula Giménez", "+54 9 11 5550 1088", "paula.gimenez@example.com", "32771450"),
            ("Esteban Morales", "+54 9 11 5550 1089", "esteban.morales@example.com", "38120445"),
            ("Nicolás Ibáñez", "+54 9 11 5550 1090", "nicolas.ibanez@example.com", "30991204"),
            ("Roberto Paz", "+54 9 11 5550 1091", "roberto.paz@example.com", "28450112"),
            ("Mariana Costa", "+54 9 11 5550 1092", "mariana.costa@example.com", "37219004"),
        ]
        owners = {}
        for full_name, phone, email, doc in owners_data:
            owner = Owner.objects.filter(clinic=clinic, full_name=full_name).first()
            if owner is None:
                owner = Owner.objects.create(
                    clinic=clinic, full_name=full_name, phone=phone, email=email, document=doc
                )
            elif not owner.email:
                owner.email = email
                owner.document = doc
                owner.save(update_fields=["email", "document", "updated_at"])
            owners[full_name] = owner

        pets_data = [
            ("HC-1084", "Milo", "Perro", "Mestizo", "Lucía Fernández", 4, Decimal("18.00"), "male", True,
             "Sensible a la penicilina", "Carácter tranquilo en consulta. Balanceado adulto dos veces al día."),
            ("HC-1085", "Luna", "Gato", "Siamés", "Martín Gómez", 2, Decimal("4.20"), "female", False,
             "", "Indoor. Vacunas al día."),
            ("HC-1086", "Nina", "Gato", "Mestizo", "Lucía Fernández", 1, Decimal("3.10"), "female", True,
             "", "Convive con Milo."),
            ("HC-1087", "Rocco", "Perro", "Bulldog francés", "Diego Salvatierra", 5, Decimal("12.50"), "male", True,
             "Braquicéfalo · evaluar vía aérea", "Control respiratorio previo a sedación."),
            ("HC-1088", "Toby", "Perro", "Caniche", "Carolina Benítez", 9, Decimal("6.40"), "male", True,
             "Soplo grado I", "Requiere ECG antes de procedimientos con anestesia."),
            ("HC-1089", "Simón", "Perro", "Golden retriever", "Paula Giménez", 7, Decimal("31.00"), "male", True,
             "", "Excelente temperamento."),
            ("HC-1090", "Kira", "Gato", "Común europeo", "Esteban Morales", 3, Decimal("3.80"), "female", True,
             "", "Nerviosa en transportadora."),
            ("HC-1091", "Olivia", "Gato", "Persa", "Nicolás Ibáñez", 6, Decimal("4.60"), "female", True,
             "Control renal semestral", "Dieta renal húmeda."),
        ]
        pets = {}
        for rec, name, sp, br_name, owner_name, years, weight, sex, neutered, alert, notes in pets_data:
            breed, _ = Breed.objects.get_or_create(
                clinic=clinic, species=species_map[sp], name=br_name
            )
            pet = Pet.objects.filter(
                clinic=clinic, name=name, owner=owners[owner_name]
            ).first()
            birth = today - timedelta(days=365 * years + 45)
            if pet is None:
                record_number = rec
                if Pet.objects.filter(clinic=clinic, record_number=record_number).exists():
                    nums = Pet.objects.filter(
                        clinic=clinic, record_number__regex=r"^HC-[0-9]{1,15}$"
                    )
                    last = (
                        nums.aggregate(
                            last=Max(Cast(Substr("record_number", 4), BigIntegerField()))
                        )["last"]
                        or 1083
                    )
                    record_number = f"HC-{last + 1}"
                pet = Pet.objects.create(
                    clinic=clinic,
                    record_number=record_number,
                    owner=owners[owner_name],
                    name=name,
                    species=species_map[sp],
                    breed=breed,
                    birth_date=birth,
                    reference_weight_kg=weight,
                    sex=sex,
                    neutered=neutered,
                    alert=alert,
                    notes=notes,
                )
            elif pet.breed is None and pet.species_id == species_map[sp].id:
                pet.breed = breed
                pet.birth_date = birth
                pet.reference_weight_kg = weight
                pet.sex = sex
                pet.neutered = neutered
                pet.alert = alert
                pet.notes = notes
                pet.save(
                    update_fields=[
                        "breed", "birth_date", "reference_weight_kg",
                        "sex", "neutered", "alert", "notes", "updated_at",
                    ]
                )
            pets[name] = pet

        sample_vaccination(clinic, pets["Milo"], users["recepcion"], today, self.stdout.write)

        # Turnos reales de consultorio para hoy (si la clínica aún no tiene turnos).
        if not Appointment.objects.filter(clinic=clinic).exists():
            sample_appts = [
                ("Milo", "valeria", "Consultorio 1", workday0, time(8, 30), time(9, 0),
                 "attended", "Control general y refuerzo antirrábico", "Peso estable de 18 kg. Sin novedades."),
                ("Kira", "valeria", "Consultorio 1", workday0, time(9, 30), time(10, 0),
                 "waiting", "Control dermatológico", "Cliente ya llegó a recepción."),
                ("Nina", "valeria", "Consultorio 1", workday1, time(10, 30), time(11, 0),
                 "confirmed", "Desparasitación trimestral", ""),
                ("Luna", "tomas", "Consultorio 2", workday0, time(9, 0), time(9, 30),
                 "confirmed", "Consulta prequirúrgica esterilización", "Traer resultados de laboratorio."),
                ("Olivia", "sofia", "Ecografía", workday1, time(10, 0), time(10, 30),
                 "confirmed", "Ecografía abdominal de control", ""),
                ("Milo", "valeria", "Consultorio 1", workday1, time(11, 0), time(11, 30),
                 "pending", "Seguimiento clínico", "Confirmar por WhatsApp 24 h antes."),
            ]
            for pet_name, vet_key, room_name, d, st, en, st_val, reason, notes in sample_appts:
                if d.isoweekday() > 5 and room_name != "Quirófano 1":
                    continue
                pet = pets[pet_name]
                Appointment.objects.create(
                    clinic=clinic,
                    pet=pet,
                    owner=pet.owner,
                    veterinarian=vets[vet_key],
                    room=rooms[room_name],
                    starts_at=datetime.combine(d, st, tzinfo=tz),
                    ends_at=datetime.combine(d, en, tzinfo=tz),
                    status=st_val,
                    waiting_since=(
                        timezone.now() - timedelta(minutes=18) if st_val == "waiting" else None
                    ),
                    reason=reason,
                    internal_notes=notes,
                    created_by=users["recepcion"],
                )

        # Cirugías realistas de demostración en Quirófano 1 (4 estados distintos de preparación).
        if not Surgery.objects.filter(clinic=clinic).exists():
            now_ts = timezone.now()

            # 1) Simón — Finalizada con parte quirúrgico firmado.
            s1_start = datetime.combine(workday0, time(8, 0), tzinfo=tz)
            s1_end = datetime.combine(workday0, time(9, 0), tzinfo=tz)
            a1 = Appointment.objects.create(
                clinic=clinic,
                pet=pets["Simón"],
                owner=pets["Simón"].owner,
                veterinarian=vets["martin"],
                room=surgery_room,
                starts_at=s1_start,
                ends_at=s1_end,
                status="attended",
                reason="Traumatología",
                internal_notes="Radiografía de control en 15 días.",
                created_by=users["recepcion"],
            )
            s1 = Surgery.objects.create(
                clinic=clinic,
                appointment=a1,
                surgery_type=surgery_types["TRAU"],
                status="completed",
                instructions="Ayuno 12 h. Traer placa de cadera.",
                confirmed_at=now_ts - timedelta(days=1),
                confirmed_by=users["recepcion"],
            )
            PreOp.objects.create(
                clinic=clinic,
                surgery=s1,
                veterinarian=vets["valeria"],
                evaluated_at=now_ts - timedelta(days=2),
                result="fit",
                findings="Laboratorio prequirúrgico y evaluación cardiovascular sin particularidades.",
            )
            e1 = Estimate.objects.create(
                clinic=clinic,
                surgery=s1,
                version=1,
                status="accepted",
                currency="ARS",
                issued_at=now_ts - timedelta(days=3),
                accepted_at=now_ts - timedelta(days=2),
                valid_until=workday0 + timedelta(days=7),
                deposit_required=Decimal("50000.00"),
            )
            EstimateLine.objects.create(
                clinic=clinic,
                estimate=e1,
                item=Item.objects.get(clinic=clinic, code="QX-TRAU"),
                description="Reducción quirúrgica de traumatología",
                quantity=Decimal("1"),
                unit_price=Decimal("165000.00"),
            )
            EstimateLine.objects.create(
                clinic=clinic,
                estimate=e1,
                item=ins_anest,
                description="Anestesia inhalatoria y monitoreo",
                quantity=Decimal("1"),
                unit_price=Decimal("25000.00"),
            )
            Payment.objects.create(
                clinic=clinic,
                owner=pets["Simón"].owner,
                estimate=e1,
                kind="deposit",
                paid_at=now_ts - timedelta(days=2),
                method="Transferencia",
                currency="ARS",
                amount=Decimal("50000.00"),
                reference="TRF-88241",
                received_by=users["recepcion"],
            )
            enc1 = Encounter.objects.create(
                clinic=clinic,
                appointment=a1,
                pet=pets["Simón"],
                owner=pets["Simón"].owner,
                veterinarian=vets["martin"],
                room=surgery_room,
                opened_at=s1_start,
                closed_at=s1_end,
                kind="surgery",
                status="closed",
            )
            ServiceOrder.objects.create(
                clinic=clinic, encounter=enc1, owner=enc1.owner, status="open", currency="ARS"
            )
            SurgeryReport.objects.create(
                clinic=clinic,
                surgery=s1,
                encounter=enc1,
                version=1,
                surgeon=vets["martin"],
                started_at=s1_start,
                ended_at=s1_end,
                outcome="Procedimiento exitoso sin sangrado relevante. Recuperación anestésica estable.",
                complications="Sin complicaciones intraoperatorias.",
                aftercare="Collar isabelino 10 días, reposo estricto y analgesia oral cada 12 h por 5 días.",
                signed_at=s1_end,
            )

            # 2) Rocco — Planificada y 100% LISTA para iniciar (4/4 indicadores completos).
            a2 = Appointment.objects.create(
                clinic=clinic,
                pet=pets["Rocco"],
                owner=pets["Rocco"].owner,
                veterinarian=vets["martin"],
                room=surgery_room,
                starts_at=datetime.combine(workday0, time(9, 30), tzinfo=tz),
                ends_at=datetime.combine(workday0, time(10, 30), tzinfo=tz),
                status="confirmed",
                reason="Cirugía de tejidos blandos",
                internal_notes="Braquicéfalo: preparar tubo endotraqueal adecuado.",
                created_by=users["recepcion"],
            )
            s2 = Surgery.objects.create(
                clinic=clinic,
                appointment=a2,
                surgery_type=surgery_types["TEJ"],
                status="planned",
                instructions="Ayuno sólido 12 h y líquido 4 h. Llegar 20 min antes.",
                confirmed_at=now_ts - timedelta(hours=18),
                confirmed_by=users["recepcion"],
            )
            PreOp.objects.create(
                clinic=clinic,
                surgery=s2,
                veterinarian=vets["valeria"],
                evaluated_at=now_ts - timedelta(days=1),
                result="fit",
                findings="Evaluación de vía aérea y perfil bioquímico aptos para anestesia general.",
            )
            e2 = Estimate.objects.create(
                clinic=clinic,
                surgery=s2,
                version=1,
                status="accepted",
                currency="ARS",
                issued_at=now_ts - timedelta(days=2),
                accepted_at=now_ts - timedelta(days=1),
                valid_until=workday0 + timedelta(days=10),
                deposit_required=Decimal("30000.00"),
            )
            EstimateLine.objects.create(
                clinic=clinic,
                estimate=e2,
                item=Item.objects.get(clinic=clinic, code="QX-TEJ"),
                description="Cirugía de tejidos blandos",
                quantity=Decimal("1"),
                unit_price=Decimal("120000.00"),
            )
            Payment.objects.create(
                clinic=clinic,
                owner=pets["Rocco"].owner,
                estimate=e2,
                kind="deposit",
                paid_at=now_ts - timedelta(days=1),
                method="Transferencia",
                currency="ARS",
                amount=Decimal("30000.00"),
                reference="TRF-90312",
                received_by=users["recepcion"],
            )

            # 3) Toby — Planificada con seña cubierta pero prequirúrgico PENDIENTE (caso A07).
            a3 = Appointment.objects.create(
                clinic=clinic,
                pet=pets["Toby"],
                owner=pets["Toby"].owner,
                veterinarian=vets["martin"],
                room=surgery_room,
                starts_at=datetime.combine(workday1, time(11, 0), tzinfo=tz),
                ends_at=datetime.combine(workday1, time(12, 0), tzinfo=tz),
                status="pending",
                reason="Limpieza dental con anestesia",
                internal_notes="Pendiente ECG por soplo grado I.",
                created_by=users["recepcion"],
            )
            s3 = Surgery.objects.create(
                clinic=clinic,
                appointment=a3,
                surgery_type=surgery_types["DENT"],
                status="planned",
                instructions="Traer electrocardiograma informado antes de confirmar.",
            )
            PreOp.objects.create(
                clinic=clinic,
                surgery=s3,
                veterinarian=vets["sofia"],
                evaluated_at=now_ts - timedelta(hours=12),
                result="pending",
                findings="Laboratorio normal. Falta confirmar electrocardiograma por soplo grado I.",
            )
            e3 = Estimate.objects.create(
                clinic=clinic,
                surgery=s3,
                version=1,
                status="accepted",
                currency="ARS",
                issued_at=now_ts - timedelta(days=2),
                accepted_at=now_ts - timedelta(days=1),
                valid_until=workday0 + timedelta(days=7),
                deposit_required=Decimal("20000.00"),
            )
            EstimateLine.objects.create(
                clinic=clinic,
                estimate=e3,
                item=Item.objects.get(clinic=clinic, code="QX-DENT"),
                description="Limpieza dental con ultrasonido y anestesia",
                quantity=Decimal("1"),
                unit_price=Decimal("85000.00"),
            )
            Payment.objects.create(
                clinic=clinic,
                owner=pets["Toby"].owner,
                estimate=e3,
                kind="deposit",
                paid_at=now_ts - timedelta(days=1),
                method="Débito",
                currency="ARS",
                amount=Decimal("20000.00"),
                reference="POS-4412",
                received_by=users["recepcion"],
            )

            # 4) Luna — Mañana, presupuesto emitido sin aceptar todavía.
            a4 = Appointment.objects.create(
                clinic=clinic,
                pet=pets["Luna"],
                owner=pets["Luna"].owner,
                veterinarian=vets["martin"],
                room=surgery_room,
                starts_at=datetime.combine(workday1, time(9, 0), tzinfo=tz),
                ends_at=datetime.combine(workday1, time(10, 0), tzinfo=tz),
                status="pending",
                reason="Esterilización",
                internal_notes="Presupuesto enviado al cliente.",
                created_by=users["recepcion"],
            )
            s4 = Surgery.objects.create(
                clinic=clinic,
                appointment=a4,
                surgery_type=surgery_types["EST"],
                status="planned",
                instructions="Ayuno sólido 10 h. Traer manta limpia para traslado.",
            )
            e4 = Estimate.objects.create(
                clinic=clinic,
                surgery=s4,
                version=1,
                status="issued",
                currency="ARS",
                issued_at=now_ts - timedelta(hours=5),
                valid_until=workday1 + timedelta(days=15),
                deposit_required=Decimal("25000.00"),
            )
            EstimateLine.objects.create(
                clinic=clinic,
                estimate=e4,
                item=Item.objects.get(clinic=clinic, code="QX-EST"),
                description="Ovariohisterectomía felina",
                quantity=Decimal("1"),
                unit_price=Decimal("95000.00"),
            )

        # Historia clínica realista de consultas para poder inspeccionar cada ficha.
        if not Encounter.objects.filter(clinic=clinic, kind="consultation").exists():
            milo_appt = Appointment.objects.filter(
                clinic=clinic, pet=pets["Milo"], status="attended"
            ).first()
            e_milo_now = Encounter.objects.create(
                clinic=clinic,
                appointment=milo_appt,
                pet=pets["Milo"],
                owner=pets["Milo"].owner,
                veterinarian=vets["valeria"],
                room=rooms["Consultorio 1"],
                opened_at=milo_appt.starts_at if milo_appt else timezone.now() - timedelta(hours=2),
                closed_at=milo_appt.ends_at if milo_appt else timezone.now() - timedelta(hours=1),
                kind="consultation",
                status="closed",
            )
            ServiceOrder.objects.create(
                clinic=clinic, encounter=e_milo_now, owner=e_milo_now.owner, status="open", currency="ARS"
            )
            ClinicalNote.objects.create(
                clinic=clinic,
                encounter=e_milo_now,
                version=1,
                author=vets["valeria"],
                weight_kg=Decimal("18.00"),
                temperature_c=Decimal("38.5"),
                reason="Control general anual y refuerzo antirrábico",
                history="La cliente refiere excelente apetito, actividad normal y sin episodios digestivos ni prurito desde el último control.",
                general_exam="Estado general óptimo, mucosas rosadas, TRC < 2 s, hidratación adecuada, linfonódulos palpables normales. Auscultación cardiopulmonar sin soplos ni rales.",
                specific_exam="Piel y pelaje íntegros sin lesiones ventrales. Cavidad oral con sarro grado I en premolares superiores. Oídos limpios.",
                presumptive_diagnosis="Paciente clínicamente sano",
                treatment="Se aplica refuerzo antirrábico anual (SC). Mantener balanceado adulto dos tomas diarias. Próximo control en 6 meses o ante cambios.",
                signed_at=e_milo_now.closed_at,
            )

            d_derm = timezone.now() - timedelta(days=76)
            e_milo_derm = Encounter.objects.create(
                clinic=clinic,
                pet=pets["Milo"],
                owner=pets["Milo"].owner,
                veterinarian=vets["tomas"],
                room=rooms["Consultorio 2"],
                opened_at=d_derm,
                closed_at=d_derm + timedelta(minutes=30),
                kind="consultation",
                status="closed",
            )
            ServiceOrder.objects.create(
                clinic=clinic, encounter=e_milo_derm, owner=e_milo_derm.owner, status="open", currency="ARS"
            )
            ClinicalNote.objects.create(
                clinic=clinic,
                encounter=e_milo_derm,
                version=1,
                author=vets["tomas"],
                weight_kg=Decimal("17.60"),
                temperature_c=Decimal("38.6"),
                reason="Prurito abdominal y enrojecimiento leve",
                history="Comenzó a rascarse la zona ventral hace 5 días tras paseo por parque. Sin cambios en la dieta.",
                general_exam="Alerta, normohidratado, mucosas rosadas, temperatura normal.",
                specific_exam="Eritema difuso leve en región inguinal y ventral, sin pústulas ni alopecia. Raspaje negativo.",
                presumptive_diagnosis="Dermatitis alérgica de contacto",
                treatment="Baño medicado con clorhexidina 2 % dos veces por semana durante 14 días. Pipeta antiparasitaria al día.",
                signed_at=d_derm + timedelta(minutes=25),
            )
            ClinicalNote.objects.create(
                clinic=clinic,
                encounter=e_milo_derm,
                version=2,
                author=vets["tomas"],
                weight_kg=Decimal("17.80"),
                temperature_c=Decimal("38.6"),
                reason="Prurito abdominal y enrojecimiento leve",
                history="Comenzó a rascarse la zona ventral hace 5 días tras paseo por parque. Sin cambios en la dieta.",
                general_exam="Alerta, normohidratado, mucosas rosadas, temperatura normal.",
                specific_exam="Eritema difuso leve en región inguinal y ventral, sin pústulas ni alopecia. Raspaje negativo.",
                presumptive_diagnosis="Dermatitis alérgica de contacto",
                treatment="Baño medicado con clorhexidina 2 % dos veces por semana durante 14 días. Evitar penicilinas por antecedente de sensibilidad. Control en 15 días.",
                signed_at=d_derm + timedelta(minutes=35),
                amendment_reason="Ajuste de peso corregido (17,8 kg) y aclaración de alergia a penicilina en indicaciones.",
            )

            d_prev = timezone.now() - timedelta(days=210)
            e_milo_prev = Encounter.objects.create(
                clinic=clinic,
                pet=pets["Milo"],
                owner=pets["Milo"].owner,
                veterinarian=vets["valeria"],
                room=rooms["Consultorio 1"],
                opened_at=d_prev,
                closed_at=d_prev + timedelta(minutes=25),
                kind="consultation",
                status="closed",
            )
            ServiceOrder.objects.create(
                clinic=clinic, encounter=e_milo_prev, owner=e_milo_prev.owner, status="open", currency="ARS"
            )
            ClinicalNote.objects.create(
                clinic=clinic,
                encounter=e_milo_prev,
                version=1,
                author=vets["valeria"],
                weight_kg=Decimal("17.40"),
                temperature_c=Decimal("38.4"),
                reason="Desparasitación interna y control preventivo",
                history="Sin síntomas. Heces formadas, consumo de agua normal.",
                general_exam="Parámetros vitales dentro de rango normal. Condición corporal 5/9.",
                specific_exam="Abdomen blando, depresible e indoloro a la palpación.",
                presumptive_diagnosis="Control preventivo sin hallazgos",
                treatment="Antiparasitario interno de amplio espectro (dosis para 18 kg), repetir en 15 días.",
                signed_at=d_prev + timedelta(minutes=25),
            )

            # Rocco — evaluación prequirúrgica clínica.
            d_rocco = timezone.now() - timedelta(days=2)
            e_rocco = Encounter.objects.create(
                clinic=clinic,
                pet=pets["Rocco"],
                owner=pets["Rocco"].owner,
                veterinarian=vets["valeria"],
                room=rooms["Consultorio 1"],
                opened_at=d_rocco,
                closed_at=d_rocco + timedelta(minutes=30),
                kind="consultation",
                status="closed",
            )
            ServiceOrder.objects.create(
                clinic=clinic, encounter=e_rocco, owner=e_rocco.owner, status="open", currency="ARS"
            )
            ClinicalNote.objects.create(
                clinic=clinic,
                encounter=e_rocco,
                version=1,
                author=vets["valeria"],
                weight_kg=Decimal("12.50"),
                temperature_c=Decimal("38.7"),
                reason="Evaluación clínica previa a cirugía de tejidos blandos",
                history="Nódulo subcutáneo en flanco izquierdo de crecimiento lento en 3 meses. Sin decaimiento ni vómitos.",
                general_exam="Paciente braquicéfalo alerta, mucosas rosadas, buena saturación basal en reposo. FC 110 lpm.",
                specific_exam="Nódulo móvil, delimitado de 2 cm en flanco izquierdo, indoloro. Narinas con estenosis leve propia de la raza.",
                presumptive_diagnosis="Masa subcutánea benigna a confirmar por histopatología",
                treatment="Se solicitan hemograma y perfil bioquímico. Apto para exéresis quirúrgica con protocolo anestésico de vía aérea segura.",
                signed_at=d_rocco + timedelta(minutes=30),
            )

            # Toby — control cardiológico.
            d_toby = timezone.now() - timedelta(days=14)
            e_toby = Encounter.objects.create(
                clinic=clinic,
                pet=pets["Toby"],
                owner=pets["Toby"].owner,
                veterinarian=vets["sofia"],
                room=rooms["Ecografía"],
                opened_at=d_toby,
                closed_at=d_toby + timedelta(minutes=35),
                kind="consultation",
                status="closed",
            )
            ServiceOrder.objects.create(
                clinic=clinic, encounter=e_toby, owner=e_toby.owner, status="open", currency="ARS"
            )
            ClinicalNote.objects.create(
                clinic=clinic,
                encounter=e_toby,
                version=1,
                author=vets["sofia"],
                weight_kg=Decimal("6.40"),
                temperature_c=Decimal("38.5"),
                reason="Control de soplo grado I y evaluación previa a limpieza dental",
                history="La cliente comenta halitosis marcada desde hace 2 meses. Tolerancia al ejercicio conservada, sin tos nocturna.",
                general_exam="Paciente geronte alerta, normohidratado. Soplo sistólico mitral grado I/VI compensado.",
                specific_exam="Enfermedad periodontal grado II en premolares y molares con gingivitis moderada.",
                presumptive_diagnosis="Enfermedad periodontal grado II · Soplo mitral grado I compensado",
                treatment="Indicación de electrocardiograma previo a limpieza dental con anestesia inhalatoria.",
                signed_at=d_toby + timedelta(minutes=35),
            )

        # Comandas, ventas de mostrador, cobros e imputaciones de ejemplo.
        if not OrderLine.objects.filter(clinic=clinic).exists():
            now_ts = timezone.now()

            # 1) Venta de mostrador saldada para Roberto Paz (cliente sin mascotas) + Comprobante X.
            o_roberto = ServiceOrder.objects.create(
                clinic=clinic,
                owner=owners["Roberto Paz"],
                encounter=None,
                status="closed",
                currency="ARS",
                closed_at=now_ts - timedelta(hours=3),
                closed_by=users["recepcion"],
            )
            OrderLine.objects.create(
                clinic=clinic,
                order=o_roberto,
                item=extra_items["MED-PIP"],
                description=extra_items["MED-PIP"].name,
                quantity=Decimal("2"),
                unit_price=extra_items["MED-PIP"].current_price,
                added_by=users["recepcion"],
            )
            OrderLine.objects.create(
                clinic=clinic,
                order=o_roberto,
                item=extra_items["MED-ANT"],
                description=extra_items["MED-ANT"].name,
                quantity=Decimal("1"),
                unit_price=extra_items["MED-ANT"].current_price,
                added_by=users["recepcion"],
            )
            p_roberto = Payment.objects.create(
                clinic=clinic,
                owner=owners["Roberto Paz"],
                estimate=None,
                kind="payment",
                paid_at=now_ts - timedelta(hours=3),
                method="Transferencia",
                currency="ARS",
                amount=Decimal("38800.00"),
                reference="MP-44021",
                received_by=users["recepcion"],
            )
            Allocation.objects.create(
                clinic=clinic,
                payment=p_roberto,
                order=o_roberto,
                amount=Decimal("38800.00"),
                applied_at=now_ts - timedelta(hours=3),
            )
            InternalDocument.objects.create(
                clinic=clinic,
                order=o_roberto,
                series="X-0001",
                number="00000001",
                issued_at=now_ts - timedelta(hours=3),
                recipient=owners["Roberto Paz"].full_name,
                total=Decimal("38800.00"),
                status="issued",
            )

            # 2) Venta de mostrador abierta con pago parcial para Mariana Costa (cliente sin mascotas).
            o_mariana = ServiceOrder.objects.create(
                clinic=clinic,
                owner=owners["Mariana Costa"],
                encounter=None,
                status="closed",
                currency="ARS",
                closed_at=now_ts - timedelta(hours=1),
                closed_by=users["recepcion"],
            )
            OrderLine.objects.create(
                clinic=clinic,
                order=o_mariana,
                item=extra_items["ALI-REN"],
                description=extra_items["ALI-REN"].name,
                quantity=Decimal("1"),
                unit_price=extra_items["ALI-REN"].current_price,
                added_by=users["recepcion"],
            )
            OrderLine.objects.create(
                clinic=clinic,
                order=o_mariana,
                item=extra_items["MED-CLO"],
                description=extra_items["MED-CLO"].name,
                quantity=Decimal("1"),
                unit_price=extra_items["MED-CLO"].current_price,
                added_by=users["recepcion"],
            )
            p_mariana = Payment.objects.create(
                clinic=clinic,
                owner=owners["Mariana Costa"],
                estimate=None,
                kind="payment",
                paid_at=now_ts - timedelta(hours=1),
                method="Efectivo",
                currency="ARS",
                amount=Decimal("20000.00"),
                reference="CAJA-102",
                received_by=users["recepcion"],
            )
            Allocation.objects.create(
                clinic=clinic,
                payment=p_mariana,
                order=o_mariana,
                amount=Decimal("20000.00"),
                applied_at=now_ts - timedelta(hours=1),
            )

            # 3) Comanda de consulta reciente de Milo (saldada + Comprobante X).
            milo_order = (
                ServiceOrder.objects.filter(
                    clinic=clinic, encounter__pet=pets["Milo"], encounter__kind="consultation"
                )
                .order_by("-encounter__opened_at")
                .first()
            )
            if milo_order:
                OrderLine.objects.create(
                    clinic=clinic,
                    order=milo_order,
                    item=extra_items["CON-GEN"],
                    description=extra_items["CON-GEN"].name,
                    quantity=Decimal("1"),
                    unit_price=extra_items["CON-GEN"].current_price,
                    added_by=users["valeria"],
                )
                OrderLine.objects.create(
                    clinic=clinic,
                    order=milo_order,
                    item=extra_items["VAC-ANT"],
                    description=extra_items["VAC-ANT"].name,
                    quantity=Decimal("1"),
                    unit_price=extra_items["VAC-ANT"].current_price,
                    added_by=users["valeria"],
                )
                milo_order.status = "closed"
                milo_order.closed_at = now_ts - timedelta(minutes=45)
                milo_order.closed_by = users["recepcion"]
                milo_order.save(update_fields=["status", "closed_at", "closed_by", "updated_at"])
                p_milo = Payment.objects.create(
                    clinic=clinic,
                    owner=milo_order.owner,
                    estimate=None,
                    kind="payment",
                    paid_at=now_ts - timedelta(minutes=45),
                    method="Débito",
                    currency="ARS",
                    amount=Decimal("40000.00"),
                    reference="POS-9914",
                    received_by=users["recepcion"],
                )
                Allocation.objects.create(
                    clinic=clinic,
                    payment=p_milo,
                    order=milo_order,
                    amount=Decimal("40000.00"),
                    applied_at=now_ts - timedelta(minutes=45),
                )
                InternalDocument.objects.create(
                    clinic=clinic,
                    order=milo_order,
                    series="X-0001",
                    number="00000002",
                    issued_at=now_ts - timedelta(minutes=45),
                    recipient=milo_order.owner.full_name,
                    total=Decimal("40000.00"),
                    status="issued",
                )

            # 4) Comanda abierta de control de Toby con consumos pendientes de cierre/cobro.
            toby_order = (
                ServiceOrder.objects.filter(
                    clinic=clinic, encounter__pet=pets["Toby"], encounter__kind="consultation"
                )
                .order_by("-encounter__opened_at")
                .first()
            )
            if toby_order:
                OrderLine.objects.create(
                    clinic=clinic,
                    order=toby_order,
                    item=extra_items["CON-GEN"],
                    description=extra_items["CON-GEN"].name,
                    quantity=Decimal("1"),
                    unit_price=extra_items["CON-GEN"].current_price,
                    added_by=users["sofia"],
                )
                OrderLine.objects.create(
                    clinic=clinic,
                    order=toby_order,
                    item=extra_items["ECO-ABD"],
                    description=extra_items["ECO-ABD"].name,
                    quantity=Decimal("1"),
                    unit_price=extra_items["ECO-ABD"].current_price,
                    added_by=users["sofia"],
                )

            # 5) Comanda quirúrgica de Simón: $190.000 con seña de $50.000 ya aplicada y $140.000 pendientes!
            simon_order = (
                ServiceOrder.objects.filter(
                    clinic=clinic, encounter__pet=pets["Simón"], encounter__kind="surgery"
                )
                .order_by("-encounter__opened_at")
                .first()
            )
            if simon_order:
                qx_trau = Item.objects.get(clinic=clinic, code="QX-TRAU")
                OrderLine.objects.create(
                    clinic=clinic,
                    order=simon_order,
                    item=qx_trau,
                    description="Osteosíntesis / cirugía traumatológica",
                    quantity=Decimal("1"),
                    unit_price=Decimal("165000.00"),
                    added_by=users["martin"],
                )
                OrderLine.objects.create(
                    clinic=clinic,
                    order=simon_order,
                    item=ins_anest,
                    description="Anestesia inhalatoria y monitoreo",
                    quantity=Decimal("1"),
                    unit_price=Decimal("25000.00"),
                    added_by=users["martin"],
                )
                simon_order.status = "closed"
                simon_order.closed_at = now_ts - timedelta(hours=4)
                simon_order.closed_by = users["recepcion"]
                simon_order.save(update_fields=["status", "closed_at", "closed_by", "updated_at"])
                simon_deposit = Payment.objects.filter(
                    clinic=clinic, owner=simon_order.owner, kind="deposit"
                ).first()
                if simon_deposit:
                    Allocation.objects.create(
                        clinic=clinic,
                        payment=simon_deposit,
                        order=simon_order,
                        amount=simon_deposit.amount,
                        applied_at=now_ts - timedelta(hours=4),
                    )

        # Cierre de caja de ayer + caja diaria abierta de hoy.
        if not CashSession.objects.filter(clinic=clinic).exists():
            now_ts = timezone.now()
            yesterday = today - timedelta(days=1)
            CashSession.objects.create(
                register=CashRegister.objects.get_or_create(clinic=clinic, branch=branch, name="Principal")[0],
                clinic=clinic,
                branch=branch,
                business_date=yesterday,
                status="closed",
                opened_at=datetime.combine(yesterday, time(8, 30), tzinfo=tz),
                opened_by=users["recepcion"],
                opening_amount=Decimal("15000.00"),
                opening_notes="Fondo de cambio inicial.",
                closed_at=datetime.combine(yesterday, time(19, 30), tzinfo=tz),
                closed_by=users["admin"],
                counted_cash=Decimal("52500.00"),
                expected_cash=Decimal("52500.00"),
                expected_non_cash=Decimal("84000.00"),
                expected_total=Decimal("136500.00"),
                difference=Decimal("0.00"),
                closing_notes="Cierre diario cuadrado sin diferencias.",
                summary_snapshot={
                    "by_method": [
                        {
                            "method": "Efectivo",
                            "is_cash": True,
                            "payments": "42000.00",
                            "deposits": "0.00",
                            "refunds": "0.00",
                            "net": "42000.00",
                            "count": 2,
                        },
                        {
                            "method": "Débito",
                            "is_cash": False,
                            "payments": "34000.00",
                            "deposits": "0.00",
                            "refunds": "0.00",
                            "net": "34000.00",
                            "count": 1,
                        },
                        {
                            "method": "Transferencia",
                            "is_cash": False,
                            "payments": "50000.00",
                            "deposits": "0.00",
                            "refunds": "0.00",
                            "net": "50000.00",
                            "count": 1,
                        },
                    ],
                    "payments_count": 4,
                    "refunds_count": 0,
                    "cash_payments_net": "42000.00",
                    "cash_in": "0.00",
                    "cash_out": "4500.00",
                    "net_collected": "126000.00",
                    "expected_cash": "52500.00",
                    "expected_non_cash": "84000.00",
                    "expected_total": "136500.00",
                },
            )
            open_session = CashSession.objects.create(
                register=CashRegister.objects.get_or_create(clinic=clinic, branch=branch, name="Principal")[0],
                clinic=clinic,
                branch=branch,
                business_date=today,
                status="open",
                opened_at=now_ts - timedelta(hours=5),
                opened_by=users["recepcion"],
                opening_amount=Decimal("15000.00"),
                opening_notes="Apertura de caja turno mañana.",
            )
            CashMovement.objects.create(
                clinic=clinic,
                session=open_session,
                kind="out",
                amount=Decimal("4500.00"),
                description="Compra de bolsas y rollos de cocina para recepción",
                occurred_at=now_ts - timedelta(hours=2),
                recorded_by=users["recepcion"],
            )

        # Garantizar cajas fijas de ejemplo (dos diarias y una periódica mensual).
        CashRegister.objects.get_or_create(
            clinic=clinic, branch=branch, name="Principal", defaults={"kind": CashRegister.Kind.DAILY}
        )
        CashRegister.objects.get_or_create(
            clinic=clinic, branch=branch, name="Mostrador", defaults={"kind": CashRegister.Kind.DAILY}
        )
        CashRegister.objects.get_or_create(
            clinic=clinic, branch=branch, name="Caja del mes", defaults={"kind": CashRegister.Kind.PERIODIC}
        )

        # Backfill de relojito de espera y sobreturno de demostración para hoy.
        now_ts = timezone.now()
        missing_timer = list(
            Appointment.objects.filter(
                clinic=clinic, status="waiting", waiting_since__isnull=True
            ).order_by("starts_at", "id")
        )
        for idx, appt in enumerate(missing_timer):
            appt.waiting_since = now_ts - timedelta(minutes=18 - min(idx * 5, 12))
            appt.save(update_fields=["waiting_since", "updated_at"])

        day_start = datetime.combine(today, time.min, tzinfo=tz)
        day_end = day_start + timedelta(days=1)
        if not Appointment.objects.filter(
            clinic=clinic,
            is_overbooking=True,
            starts_at__gte=day_start,
            starts_at__lt=day_end,
        ).exists():
            ob_start = datetime.combine(today, time(9, 30), tzinfo=tz)
            ob_end = datetime.combine(today, time(10, 0), tzinfo=tz)
            candidate_pet = None
            for pet_key in ("Nina", "Milo", "Olivia", "Toby", "Rocco"):
                p = pets[pet_key]
                has_conflict = (
                    Appointment.objects.filter(
                        clinic=clinic,
                        pet=p,
                        starts_at__lt=ob_end,
                        ends_at__gt=ob_start,
                    )
                    .exclude(status="cancelled")
                    .exists()
                )
                if not has_conflict:
                    candidate_pet = p
                    break
            if candidate_pet is not None:
                Appointment.objects.create(
                    clinic=clinic,
                    pet=candidate_pet,
                    owner=candidate_pet.owner,
                    veterinarian=vets["valeria"],
                    room=rooms["Consultorio 1"],
                    starts_at=ob_start,
                    ends_at=ob_end,
                    status="waiting",
                    is_overbooking=True,
                    waiting_since=now_ts - timedelta(minutes=11),
                    reason="Sobreturno: control clínico sin turno previo",
                    internal_notes="Ingresado desde recepción como sobreturno en sala de espera.",
                    created_by=users["recepcion"],
                )

        sample_followup(clinic, branch, users["recepcion"], pets["Luna"], timezone.now(), self.stdout.write)
        return credentials
