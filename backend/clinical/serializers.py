from decimal import Decimal
from zoneinfo import ZoneInfo

from rest_framework import serializers

from surgery.serializers import SurgeryReportSerializer, age_on_date
from .models import ClinicalNote, Encounter


class ClinicalNoteSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(read_only=True)
    author_name = serializers.CharField(source="author.user.full_name", read_only=True)
    author_specialty = serializers.CharField(source="author.specialty", read_only=True)

    class Meta:
        model = ClinicalNote
        fields = [
            "id",
            "version",
            "author_id",
            "author_name",
            "author_specialty",
            "weight_kg",
            "temperature_c",
            "reason",
            "history",
            "general_exam",
            "specific_exam",
            "treatment",
            "presumptive_diagnosis",
            "signed_at",
            "amendment_reason",
            "created_at",
            "updated_at",
        ]


class ClinicalNoteInputSerializer(serializers.Serializer):
    author_id = serializers.UUIDField(required=False)
    weight_kg = serializers.DecimalField(
        max_digits=12,
        decimal_places=3,
        min_value=Decimal("0.01"),
        allow_null=True,
        required=False,
    )
    temperature_c = serializers.DecimalField(
        max_digits=12,
        decimal_places=3,
        min_value=Decimal("25.0"),
        max_value=Decimal("45.0"),
        allow_null=True,
        required=False,
    )
    reason = serializers.CharField(max_length=2000)
    history = serializers.CharField(max_length=4000, required=False, allow_blank=True, default="")
    general_exam = serializers.CharField(
        max_length=4000, required=False, allow_blank=True, default=""
    )
    specific_exam = serializers.CharField(
        max_length=4000, required=False, allow_blank=True, default=""
    )
    presumptive_diagnosis = serializers.CharField(
        max_length=2000, required=False, allow_blank=True, default=""
    )
    treatment = serializers.CharField(max_length=4000, required=False, allow_blank=True, default="")
    sign = serializers.BooleanField(default=False)
    close_encounter = serializers.BooleanField(default=False)
    amendment_reason = serializers.CharField(
        max_length=1000, required=False, allow_blank=True, default=""
    )

    def validate_reason(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Ingresá el motivo de consulta.")
        return text

    def validate(self, data):
        if data.get("close_encounter") and not data.get("sign"):
            raise serializers.ValidationError(
                "Para cerrar la atención debés firmar la evolución clínica."
            )
        return data


class EncounterCreateSerializer(serializers.Serializer):
    appointment_id = serializers.UUIDField(required=False, allow_null=True)
    pet_id = serializers.UUIDField(required=False)
    veterinarian_id = serializers.UUIDField(required=False)
    room_id = serializers.UUIDField(required=False)
    kind = serializers.ChoiceField(
        choices=Encounter._meta.get_field("kind").choices, default="consultation"
    )
    note = ClinicalNoteInputSerializer(required=False)

    def validate(self, data):
        if not data.get("appointment_id") and not data.get("pet_id"):
            raise serializers.ValidationError(
                "Indicá un turno o un paciente para abrir la atención clínica."
            )
        return data


class EncounterSerializer(serializers.ModelSerializer):
    appointment_id = serializers.UUIDField(read_only=True)
    appointment_reason = serializers.SerializerMethodField()
    appointment_is_overbooking = serializers.SerializerMethodField()
    pet_id = serializers.UUIDField(read_only=True)
    pet_name = serializers.CharField(source="pet.name", read_only=True)
    pet_alert = serializers.CharField(source="pet.alert", read_only=True)
    species = serializers.CharField(source="pet.species.name", read_only=True)
    record_number = serializers.CharField(source="pet.record_number", read_only=True)
    age_at_visit = serializers.SerializerMethodField()
    owner_id = serializers.UUIDField(read_only=True)
    owner_name = serializers.CharField(source="owner.full_name", read_only=True)
    veterinarian_id = serializers.UUIDField(read_only=True)
    veterinarian_name = serializers.CharField(source="veterinarian.user.full_name", read_only=True)
    veterinarian_specialty = serializers.CharField(source="veterinarian.specialty", read_only=True)
    room_id = serializers.UUIDField(read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True)
    day = serializers.SerializerMethodField()
    opened_time = serializers.SerializerMethodField()
    latest_note = serializers.SerializerMethodField()
    notes = serializers.SerializerMethodField()
    surgery_id = serializers.SerializerMethodField()
    surgery_type_name = serializers.SerializerMethodField()
    latest_surgery_report = serializers.SerializerMethodField()
    surgery_reports = serializers.SerializerMethodField()

    class Meta:
        model = Encounter
        fields = [
            "id",
            "kind",
            "status",
            "opened_at",
            "closed_at",
            "day",
            "opened_time",
            "appointment_id",
            "appointment_reason",
            "appointment_is_overbooking",
            "pet_id",
            "pet_name",
            "pet_alert",
            "species",
            "record_number",
            "age_at_visit",
            "owner_id",
            "owner_name",
            "veterinarian_id",
            "veterinarian_name",
            "veterinarian_specialty",
            "room_id",
            "room_name",
            "latest_note",
            "notes",
            "surgery_id",
            "surgery_type_name",
            "latest_surgery_report",
            "surgery_reports",
        ]

    def _opened_local(self, obj):
        return obj.opened_at.astimezone(ZoneInfo(obj.clinic.timezone))

    def get_day(self, obj):
        return self._opened_local(obj).date().isoformat()

    def get_opened_time(self, obj):
        return self._opened_local(obj).strftime("%H:%M")

    def get_age_at_visit(self, obj):
        return age_on_date(obj.pet.birth_date, self._opened_local(obj).date())

    def get_appointment_reason(self, obj):
        return obj.appointment.reason if obj.appointment_id else ""

    def get_appointment_is_overbooking(self, obj):
        return bool(obj.appointment.is_overbooking) if obj.appointment_id else False

    def _ordered_notes(self, obj):
        return sorted(obj.clinicalnote_set.all(), key=lambda n: n.version, reverse=True)

    def get_latest_note(self, obj):
        rows = self._ordered_notes(obj)
        return ClinicalNoteSerializer(rows[0]).data if rows else None

    def get_notes(self, obj):
        return ClinicalNoteSerializer(self._ordered_notes(obj), many=True).data

    def _ordered_reports(self, obj):
        return sorted(obj.surgeryreport_set.all(), key=lambda r: r.version, reverse=True)

    def get_latest_surgery_report(self, obj):
        rows = self._ordered_reports(obj)
        return SurgeryReportSerializer(rows[0]).data if rows else None

    def get_surgery_reports(self, obj):
        return SurgeryReportSerializer(self._ordered_reports(obj), many=True).data

    def _surgery(self, obj):
        if not obj.appointment_id:
            return None
        try:
            return obj.appointment.surgery
        except Exception:
            return None

    def get_surgery_id(self, obj):
        s = self._surgery(obj)
        return str(s.id) if s else None

    def get_surgery_type_name(self, obj):
        s = self._surgery(obj)
        return s.surgery_type.name if s else None
