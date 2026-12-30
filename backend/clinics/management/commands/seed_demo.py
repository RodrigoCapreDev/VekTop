from datetime import datetime, time, timedelta
from decimal import Decimal
from secrets import token_urlsafe
from uuid import UUID
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import BigIntegerField, Max
from django.db.models.functions import Cast, Substr
from django.utils import timezone

from accounts.models import User, Veterinarian
from appointments.models import Appointment, Room, Shift
from billing.models import Payment, ServiceOrder
from catalog.models import Estimate, EstimateLine, Item
from clinical.models import Encounter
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
                "unit": "kit",
                "current_price": Decimal("25000.00"),
            },
        )

        # Tutores y pacientes realistas (con múltiples mascotas por tutor, alertas y perfiles).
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

        # Turnos reales de consultorio para hoy (si la clínica aún no tiene turnos).
        if not Appointment.objects.filter(clinic=clinic).exists():
            sample_appts = [
                ("Milo", "valeria", "Consultorio 1", workday0, time(8, 30), time(9, 0),
                 "attended", "Control general y refuerzo antirrábico", "Peso estable de 18 kg. Sin novedades."),
                ("Kira", "valeria", "Consultorio 1", workday0, time(9, 30), time(10, 0),
                 "waiting", "Control dermatológico", "Tutor ya llegó a recepción."),
                ("Nina", "valeria", "Consultorio 1", workday0, time(10, 30), time(11, 0),
                 "confirmed", "Desparasitación trimestral", ""),
                ("Luna", "tomas", "Consultorio 2", workday0, time(9, 0), time(9, 30),
                 "confirmed", "Consulta prequirúrgica esterilización", "Traer resultados de laboratorio."),
                ("Olivia", "sofia", "Ecografía", workday0, time(10, 0), time(10, 30),
                 "waiting", "Ecografía abdominal de control", "Llegó en ayuno de 8 horas."),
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
                clinic=clinic, encounter=enc1, status="open", currency="ARS"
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
                starts_at=datetime.combine(workday0, time(11, 0), tzinfo=tz),
                ends_at=datetime.combine(workday0, time(12, 0), tzinfo=tz),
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
                internal_notes="Presupuesto enviado al tutor.",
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

        return credentials
