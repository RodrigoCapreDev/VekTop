from datetime import datetime
from zoneinfo import ZoneInfo

from django.db.models import Q
from rest_framework import serializers

from accounts.models import Veterinarian
from patients.models import Pet
from patients.serializers import PetSerializer
from .models import Appointment, Block, Room, Shift

WEEKDAYS = {
    1: "Lunes",
    2: "Martes",
    3: "Miércoles",
    4: "Jueves",
    5: "Viernes",
    6: "Sábado",
    7: "Domingo",
}

ALLOWED_APPOINTMENT_TRANSITIONS = {
    "pending": {"pending", "confirmed", "waiting", "cancelled"},
    "confirmed": {"confirmed", "waiting", "cancelled"},
    "waiting": {"waiting", "attended", "cancelled"},
    "attended": {"attended"},
    "cancelled": {"cancelled"},
}


def validate_hhmm(value):
    if value.second or value.microsecond:
        raise serializers.ValidationError("Usá horarios en formato HH:MM.")
    return value


def resolve_booking_slot(
    *,
    clinic,
    branch,
    veterinarian,
    day,
    start_local,
    end_local,
    pet,
    room=None,
    required_room_kind=None,
    exclude_appointment_id=None,
    is_overbooking=False,
):
    if end_local <= start_local:
        raise serializers.ValidationError("El horario de fin debe ser posterior al inicio.")

    shifts = (
        Shift.objects.filter(
            clinic=clinic,
            veterinarian=veterinarian,
            room__branch=branch,
            room__active=True,
            weekday=day.isoweekday(),
            valid_from__lte=day,
            start_local__lte=start_local,
            end_local__gte=end_local,
        )
        .filter(Q(valid_to__isnull=True) | Q(valid_to__gte=day))
        .select_related("room")
    )

    if is_overbooking:
        if room is None:
            shift = shifts.first()
            if shift is not None:
                room = shift.room
            else:
                day_shift = (
                    Shift.objects.filter(
                        clinic=clinic,
                        veterinarian=veterinarian,
                        room__branch=branch,
                        room__active=True,
                        weekday=day.isoweekday(),
                        valid_from__lte=day,
                    )
                    .filter(Q(valid_to__isnull=True) | Q(valid_to__gte=day))
                    .select_related("room")
                    .first()
                )
                if day_shift is not None:
                    room = day_shift.room
                else:
                    room = (
                        Room.objects.filter(
                            clinic=clinic, branch=branch, active=True, kind="consultation"
                        )
                        .order_by("name", "id")
                        .first()
                        or Room.objects.filter(clinic=clinic, branch=branch, active=True)
                        .order_by("name", "id")
                        .first()
                    )
            if room is None:
                raise serializers.ValidationError(
                    "No hay un consultorio activo disponible para el sobreturno."
                )
    else:
        if room is not None:
            shift = shifts.filter(room=room).first()
            if shift is None:
                if shifts.exists():
                    raise serializers.ValidationError(
                        "El consultorio no coincide con el horario configurado."
                    )
                raise serializers.ValidationError(
                    "El turno completo debe quedar dentro de una franja del profesional."
                )
        else:
            shift = shifts.first()
            if shift is None:
                raise serializers.ValidationError(
                    "El turno completo debe quedar dentro de una franja del profesional."
                )
            room = shift.room

    if required_room_kind and room.kind != required_room_kind:
        raise serializers.ValidationError("La sala seleccionada debe ser de tipo quirófano.")

    tz = ZoneInfo(clinic.timezone)
    starts_at = datetime.combine(day, start_local, tzinfo=tz)
    ends_at = datetime.combine(day, end_local, tzinfo=tz)

    if not is_overbooking:
        if (
            Block.objects.filter(clinic=clinic, starts_at__lt=ends_at, ends_at__gt=starts_at)
            .filter(Q(veterinarian=veterinarian) | Q(room=room))
            .exists()
        ):
            raise serializers.ValidationError(
                "Hay un bloqueo horario para ese profesional o consultorio."
            )

    conflict_filter = Q(pet=pet) if is_overbooking else (Q(veterinarian=veterinarian) | Q(room=room) | Q(pet=pet))
    conflicts = (
        Appointment.objects.filter(clinic=clinic, starts_at__lt=ends_at, ends_at__gt=starts_at)
        .exclude(status="cancelled")
        .filter(conflict_filter)
    )
    if not is_overbooking:
        conflicts = conflicts.filter(Q(pet=pet) | Q(is_overbooking=False))
    if exclude_appointment_id is not None:
        conflicts = conflicts.exclude(pk=exclude_appointment_id)
    if conflicts.exists():
        if is_overbooking:
            raise serializers.ValidationError(
                "Este paciente ya tiene un turno registrado en ese horario."
            )
        raise serializers.ValidationError(
            "El profesional, el paciente o el consultorio ya tienen un turno en ese horario."
        )

    return room, starts_at, ends_at


class RoomSerializer(serializers.ModelSerializer):
    name = serializers.CharField(max_length=180)
    kind = serializers.ChoiceField(
        choices=Room._meta.get_field("kind").choices,
        default="consultation",
    )

    class Meta:
        model = Room
        fields = ["id", "name", "kind"]

    def validate_name(self, value):
        name = value.strip()
        if not name:
            raise serializers.ValidationError("Ingresá un nombre para el consultorio.")
        branch = self.context["branch"]
        existing = Room.objects.filter(clinic=branch.clinic, branch=branch, name__iexact=name)
        if self.instance:
            existing = existing.exclude(pk=self.instance.pk)
        if existing.exists():
            raise serializers.ValidationError(
                "Ya existe una sala registrada con ese nombre en esta sede."
            )
        return name


class ShiftSerializer(serializers.ModelSerializer):
    veterinarian_id = serializers.UUIDField(read_only=True)
    veterinarian_name = serializers.CharField(source="veterinarian.user.full_name", read_only=True)
    veterinarian_specialty = serializers.CharField(source="veterinarian.specialty", read_only=True)
    room_id = serializers.UUIDField(read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True)
    room_kind = serializers.CharField(source="room.kind", read_only=True)
    start_local = serializers.TimeField(format="%H:%M", read_only=True)
    end_local = serializers.TimeField(format="%H:%M", read_only=True)

    class Meta:
        model = Shift
        fields = [
            "id",
            "veterinarian_id",
            "veterinarian_name",
            "veterinarian_specialty",
            "room_id",
            "room_name",
            "room_kind",
            "weekday",
            "start_local",
            "end_local",
            "slot_minutes",
            "valid_from",
            "valid_to",
        ]


class ShiftInputSerializer(serializers.Serializer):
    weekday = serializers.IntegerField(min_value=1, max_value=7)
    veterinarian_id = serializers.UUIDField()
    room_id = serializers.UUIDField()
    start_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"])
    end_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"])
    slot_minutes = serializers.IntegerField(min_value=1, max_value=720, default=30)

    def validate_start_local(self, value):
        return validate_hhmm(value)

    def validate_end_local(self, value):
        return validate_hhmm(value)

    def validate(self, data):
        if data["end_local"] <= data["start_local"]:
            day = WEEKDAYS[data["weekday"]]
            raise serializers.ValidationError(f"{day} · El fin debe ser posterior al inicio.")
        return data


class WeeklyScheduleInputSerializer(serializers.Serializer):
    shifts = ShiftInputSerializer(many=True)

    def validate_shifts(self, rows):
        user = self.context["request"].user
        branch = self.context["branch"]

        vets = {
            vet.id: vet
            for vet in Veterinarian.objects.for_user(user)
            .filter(active=True, user__is_active=True)
            .select_related("user")
        }
        rooms = {
            room.id: room
            for room in Room.objects.for_user(user).filter(branch=branch, active=True)
        }

        resolved = []
        for row in rows:
            vet = vets.get(row["veterinarian_id"])
            if vet is None:
                raise serializers.ValidationError("El profesional seleccionado no está disponible.")
            room = rooms.get(row["room_id"])
            if room is None:
                raise serializers.ValidationError("El consultorio seleccionado no está disponible.")
            entry = {**row, "veterinarian": vet, "room": room}
            for other in resolved:
                if (
                    other["weekday"] == entry["weekday"]
                    and other["start_local"] < entry["end_local"]
                    and entry["start_local"] < other["end_local"]
                ):
                    day = WEEKDAYS[entry["weekday"]]
                    if other["veterinarian_id"] == entry["veterinarian_id"]:
                        raise serializers.ValidationError(
                            f"{day} · {vet.user.full_name} ya tiene asignada la franja "
                            f"{other['start_local']:%H:%M}–{other['end_local']:%H:%M}."
                        )
                    if other["room_id"] == entry["room_id"]:
                        raise serializers.ValidationError(
                            f"{day} · {room.name} ya tiene asignada la franja "
                            f"{other['start_local']:%H:%M}–{other['end_local']:%H:%M}."
                        )
            resolved.append(entry)
        return resolved


class AppointmentSerializer(serializers.ModelSerializer):
    pet_id = serializers.UUIDField(read_only=True)
    pet_name = serializers.CharField(source="pet.name", read_only=True)
    pet_alert = serializers.CharField(source="pet.alert", read_only=True)
    species = serializers.CharField(source="pet.species.name", read_only=True)
    record_number = serializers.CharField(source="pet.record_number", read_only=True)
    owner_id = serializers.UUIDField(read_only=True)
    owner_name = serializers.CharField(source="owner.full_name", read_only=True)
    owner_phone = serializers.CharField(source="owner.phone", read_only=True)
    veterinarian_id = serializers.UUIDField(read_only=True)
    veterinarian_name = serializers.CharField(source="veterinarian.user.full_name", read_only=True)
    veterinarian_specialty = serializers.CharField(source="veterinarian.specialty", read_only=True)
    room_id = serializers.UUIDField(read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True)
    room_kind = serializers.CharField(source="room.kind", read_only=True)
    day = serializers.SerializerMethodField()
    start_local = serializers.SerializerMethodField()
    end_local = serializers.SerializerMethodField()
    surgery_id = serializers.SerializerMethodField()
    encounter_id = serializers.SerializerMethodField()
    encounter_status = serializers.SerializerMethodField()

    class Meta:
        model = Appointment
        fields = [
            "id",
            "pet_id",
            "pet_name",
            "pet_alert",
            "species",
            "record_number",
            "owner_id",
            "owner_name",
            "owner_phone",
            "veterinarian_id",
            "veterinarian_name",
            "veterinarian_specialty",
            "room_id",
            "room_name",
            "room_kind",
            "day",
            "start_local",
            "end_local",
            "starts_at",
            "ends_at",
            "status",
            "is_overbooking",
            "waiting_since",
            "reason",
            "internal_notes",
            "surgery_id",
            "encounter_id",
            "encounter_status",
        ]

    def _local(self, obj, field):
        tz = ZoneInfo(obj.clinic.timezone)
        return getattr(obj, field).astimezone(tz)

    def get_day(self, obj):
        return self._local(obj, "starts_at").date().isoformat()

    def get_start_local(self, obj):
        return self._local(obj, "starts_at").strftime("%H:%M")

    def get_end_local(self, obj):
        return self._local(obj, "ends_at").strftime("%H:%M")

    def get_surgery_id(self, obj):
        try:
            return str(obj.surgery.id)
        except Appointment.surgery.RelatedObjectDoesNotExist:
            return None

    def get_encounter_id(self, obj):
        try:
            return str(obj.encounter.id)
        except Appointment.encounter.RelatedObjectDoesNotExist:
            return None

    def get_encounter_status(self, obj):
        try:
            return obj.encounter.status
        except Appointment.encounter.RelatedObjectDoesNotExist:
            return None


class AppointmentCreateSerializer(serializers.Serializer):
    pet_id = serializers.UUIDField(required=False)
    quick_pet = PetSerializer(required=False)
    veterinarian_id = serializers.UUIDField()
    room_id = serializers.UUIDField(required=False, allow_null=True)
    day = serializers.DateField()
    start_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"])
    end_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"])
    reason = serializers.CharField(max_length=500)
    internal_notes = serializers.CharField(required=False, allow_blank=True, default="")
    is_overbooking = serializers.BooleanField(required=False, default=False)
    status = serializers.ChoiceField(
        choices=[("pending", "Pendiente"), ("confirmed", "Confirmado"), ("waiting", "En espera")],
        default="pending",
    )

    def validate_start_local(self, value):
        return validate_hhmm(value)

    def validate_end_local(self, value):
        return validate_hhmm(value)

    def validate_reason(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Ingresá el motivo de consulta.")
        return text

    def validate(self, data):
        has_pet_id = "pet_id" in data
        has_quick = "quick_pet" in data
        if has_pet_id == has_quick:
            raise serializers.ValidationError("Seleccioná un paciente o registrá un alta rápida.")
        if data["end_local"] <= data["start_local"]:
            raise serializers.ValidationError("El horario de fin debe ser posterior al inicio.")
        return data

    def resolve_pet(self, clinic, user, data):
        if "pet_id" in data:
            try:
                pet = Pet.objects.for_user(user).select_related("owner", "species").get(
                    pk=data["pet_id"], owner__active=True
                )
            except Pet.DoesNotExist:
                raise serializers.ValidationError("El paciente seleccionado no está disponible.")
            if pet.deceased_on is not None:
                raise serializers.ValidationError("No se pueden agendar turnos para un paciente fallecido.")
            if not pet.active:
                raise serializers.ValidationError("El paciente seleccionado no está disponible.")
            return pet
        pet_serializer = PetSerializer(
            data=self.initial_data.get("quick_pet"), context=self.context
        )
        pet_serializer.is_valid(raise_exception=True)
        return pet_serializer.save(clinic=clinic)


class AppointmentUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=Appointment._meta.get_field("status").choices, required=False
    )
    internal_notes = serializers.CharField(required=False, allow_blank=True)
    reason = serializers.CharField(max_length=500, required=False)
    veterinarian_id = serializers.UUIDField(required=False)
    room_id = serializers.UUIDField(required=False, allow_null=True)
    day = serializers.DateField(required=False)
    start_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"], required=False)
    end_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"], required=False)

    def validate_start_local(self, value):
        return validate_hhmm(value)

    def validate_end_local(self, value):
        return validate_hhmm(value)

    def validate_reason(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Ingresá el motivo de consulta.")
        return text
