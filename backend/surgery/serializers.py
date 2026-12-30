from zoneinfo import ZoneInfo

from rest_framework import serializers

from appointments.serializers import validate_hhmm
from .models import PreOp, Surgery, SurgeryType

ALLOWED_SURGERY_TRANSITIONS = {
    "planned": {"planned", "in_progress", "cancelled"},
    "in_progress": {"in_progress", "completed"},
    "completed": {"completed"},
    "cancelled": {"cancelled"},
}


class SurgeryTypeSerializer(serializers.ModelSerializer):
    code = serializers.CharField(max_length=180)
    name = serializers.CharField(max_length=180)

    class Meta:
        model = SurgeryType
        fields = ["id", "code", "name"]

    def validate_code(self, value):
        code = value.strip().upper()
        if not code:
            raise serializers.ValidationError("Ingresá un código para el procedimiento.")
        clinic = self.context["clinic"]
        existing = SurgeryType.objects.filter(clinic=clinic, code__iexact=code)
        if self.instance:
            existing = existing.exclude(pk=self.instance.pk)
        if existing.exists():
            raise serializers.ValidationError("Ya existe un tipo de cirugía con ese código.")
        return code

    def validate_name(self, value):
        name = value.strip()
        if not name:
            raise serializers.ValidationError("Ingresá un nombre para el procedimiento.")
        return name


class PreOpSerializer(serializers.ModelSerializer):
    veterinarian_id = serializers.UUIDField(read_only=True)
    veterinarian_name = serializers.CharField(source="veterinarian.user.full_name", read_only=True)
    veterinarian_specialty = serializers.CharField(source="veterinarian.specialty", read_only=True)

    class Meta:
        model = PreOp
        fields = [
            "id",
            "veterinarian_id",
            "veterinarian_name",
            "veterinarian_specialty",
            "evaluated_at",
            "result",
            "findings",
        ]


class PreOpCreateSerializer(serializers.Serializer):
    veterinarian_id = serializers.UUIDField(required=False)
    result = serializers.ChoiceField(choices=PreOp._meta.get_field("result").choices)
    findings = serializers.CharField(max_length=2000)

    def validate_findings(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Describí los hallazgos de la evaluación.")
        return text


class SurgerySerializer(serializers.ModelSerializer):
    surgery_type_id = serializers.UUIDField(read_only=True)
    surgery_type_code = serializers.CharField(source="surgery_type.code", read_only=True)
    surgery_type_name = serializers.CharField(source="surgery_type.name", read_only=True)
    appointment_id = serializers.UUIDField(read_only=True)
    appointment_status = serializers.CharField(source="appointment.status", read_only=True)
    pet_id = serializers.UUIDField(source="appointment.pet_id", read_only=True)
    pet_name = serializers.CharField(source="appointment.pet.name", read_only=True)
    species = serializers.CharField(source="appointment.pet.species.name", read_only=True)
    breed = serializers.SerializerMethodField()
    record_number = serializers.CharField(source="appointment.pet.record_number", read_only=True)
    birth_date = serializers.DateField(source="appointment.pet.birth_date", read_only=True)
    alert = serializers.CharField(source="appointment.pet.alert", read_only=True)
    owner_id = serializers.UUIDField(source="appointment.owner_id", read_only=True)
    owner_name = serializers.CharField(source="appointment.owner.full_name", read_only=True)
    owner_phone = serializers.CharField(source="appointment.owner.phone", read_only=True)
    veterinarian_id = serializers.UUIDField(source="appointment.veterinarian_id", read_only=True)
    veterinarian_name = serializers.CharField(
        source="appointment.veterinarian.user.full_name", read_only=True
    )
    veterinarian_specialty = serializers.CharField(
        source="appointment.veterinarian.specialty", read_only=True
    )
    room_id = serializers.UUIDField(source="appointment.room_id", read_only=True)
    room_name = serializers.CharField(source="appointment.room.name", read_only=True)
    confirmed_by_name = serializers.SerializerMethodField()
    day = serializers.SerializerMethodField()
    start_local = serializers.SerializerMethodField()
    end_local = serializers.SerializerMethodField()
    starts_at = serializers.DateTimeField(source="appointment.starts_at", read_only=True)
    ends_at = serializers.DateTimeField(source="appointment.ends_at", read_only=True)
    latest_preop = serializers.SerializerMethodField()
    preops = serializers.SerializerMethodField()

    class Meta:
        model = Surgery
        fields = [
            "id",
            "status",
            "instructions",
            "confirmed_at",
            "confirmed_by_name",
            "surgery_type_id",
            "surgery_type_code",
            "surgery_type_name",
            "appointment_id",
            "appointment_status",
            "day",
            "start_local",
            "end_local",
            "starts_at",
            "ends_at",
            "pet_id",
            "pet_name",
            "species",
            "breed",
            "record_number",
            "birth_date",
            "alert",
            "owner_id",
            "owner_name",
            "owner_phone",
            "veterinarian_id",
            "veterinarian_name",
            "veterinarian_specialty",
            "room_id",
            "room_name",
            "latest_preop",
            "preops",
        ]

    def _local(self, obj, field):
        tz = ZoneInfo(obj.clinic.timezone)
        return getattr(obj.appointment, field).astimezone(tz)

    def get_breed(self, obj):
        return obj.appointment.pet.breed.name if obj.appointment.pet.breed else ""

    def get_confirmed_by_name(self, obj):
        return obj.confirmed_by.full_name if obj.confirmed_by else None

    def get_day(self, obj):
        return self._local(obj, "starts_at").date().isoformat()

    def get_start_local(self, obj):
        return self._local(obj, "starts_at").strftime("%H:%M")

    def get_end_local(self, obj):
        return self._local(obj, "ends_at").strftime("%H:%M")

    def _ordered_preops(self, obj):
        return sorted(obj.preop_set.all(), key=lambda p: (p.evaluated_at, p.created_at), reverse=True)

    def get_latest_preop(self, obj):
        rows = self._ordered_preops(obj)
        return PreOpSerializer(rows[0]).data if rows else None

    def get_preops(self, obj):
        return PreOpSerializer(self._ordered_preops(obj), many=True).data


class SurgeryCreateSerializer(serializers.Serializer):
    pet_id = serializers.UUIDField()
    surgery_type_id = serializers.UUIDField()
    veterinarian_id = serializers.UUIDField()
    room_id = serializers.UUIDField()
    day = serializers.DateField()
    start_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"])
    end_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"])
    instructions = serializers.CharField(required=False, allow_blank=True, default="")
    internal_notes = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_start_local(self, value):
        return validate_hhmm(value)

    def validate_end_local(self, value):
        return validate_hhmm(value)

    def validate(self, data):
        if data["end_local"] <= data["start_local"]:
            raise serializers.ValidationError("El horario de fin debe ser posterior al inicio.")
        return data


class SurgeryUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=Surgery._meta.get_field("status").choices, required=False
    )
    instructions = serializers.CharField(required=False, allow_blank=True)
    confirm = serializers.BooleanField(required=False)
