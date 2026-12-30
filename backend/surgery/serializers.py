from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo

from rest_framework import serializers

from appointments.serializers import validate_hhmm
from billing.models import Payment
from catalog.models import Estimate, EstimateLine
from .models import PreOp, Surgery, SurgeryReport, SurgeryType

ALLOWED_SURGERY_TRANSITIONS = {
    "planned": {"planned", "in_progress", "cancelled"},
    "in_progress": {"in_progress", "completed"},
    "completed": {"completed"},
    "cancelled": {"cancelled"},
}

ALLOWED_ESTIMATE_TRANSITIONS = {
    "draft": {"draft", "issued", "accepted", "rejected", "expired"},
    "issued": {"issued", "accepted", "rejected", "expired"},
    "accepted": {"accepted"},
    "rejected": {"rejected"},
    "expired": {"expired"},
}

CENT = Decimal("0.01")


def round_money(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def age_on_date(birth_date, target_date):
    if not birth_date:
        return "Sin dato"
    if target_date < birth_date:
        return "Sin dato"
    years = target_date.year - birth_date.year - (
        (target_date.month, target_date.day) < (birth_date.month, birth_date.day)
    )
    if years >= 1:
        return "1 año" if years == 1 else f"{years} años"
    months = (target_date.year - birth_date.year) * 12 + (target_date.month - birth_date.month)
    if target_date.day < birth_date.day:
        months -= 1
    if months <= 0:
        return "Menos de 1 mes"
    return "1 mes" if months == 1 else f"{months} meses"


def estimate_total(estimate):
    total = Decimal("0.00")
    for line in estimate.estimateline_set.all():
        total += round_money(line.quantity * line.unit_price)
    return round_money(total)


def surgery_deposit_net(surgery):
    total = Decimal("0.00")
    for estimate in surgery.estimate_set.all():
        for payment in estimate.payment_set.all():
            if payment.kind == "deposit":
                total += payment.amount
                for refund in payment.refund_set.all():
                    total -= refund.amount
    return round_money(total)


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


class EstimateLineSerializer(serializers.ModelSerializer):
    item_id = serializers.UUIDField(read_only=True)
    subtotal = serializers.SerializerMethodField()

    class Meta:
        model = EstimateLine
        fields = ["id", "item_id", "description", "quantity", "unit_price", "subtotal"]

    def get_subtotal(self, obj):
        return f"{round_money(obj.quantity * obj.unit_price):.2f}"


class EstimateSerializer(serializers.ModelSerializer):
    lines = EstimateLineSerializer(source="estimateline_set", many=True, read_only=True)
    total = serializers.SerializerMethodField()

    class Meta:
        model = Estimate
        fields = [
            "id",
            "version",
            "status",
            "currency",
            "issued_at",
            "valid_until",
            "accepted_at",
            "deposit_required",
            "total",
            "lines",
        ]

    def get_total(self, obj):
        return f"{estimate_total(obj):.2f}"


class EstimateLineInputSerializer(serializers.Serializer):
    item_id = serializers.UUIDField(required=False, allow_null=True)
    description = serializers.CharField(max_length=180)
    quantity = serializers.DecimalField(
        max_digits=12, decimal_places=3, min_value=Decimal("0.001"), default=Decimal("1")
    )
    unit_price = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0")
    )

    def validate_description(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Ingresá la descripción del concepto.")
        return text


class EstimateCreateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[("draft", "Borrador"), ("issued", "Emitido"), ("accepted", "Aceptado")],
        default="issued",
    )
    valid_until = serializers.DateField(required=False, allow_null=True)
    deposit_required = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0"), default=Decimal("0")
    )
    lines = EstimateLineInputSerializer(many=True, min_length=1)


class EstimateStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Estimate._meta.get_field("status").choices)


class DepositSerializer(serializers.ModelSerializer):
    received_by_name = serializers.CharField(source="received_by.full_name", read_only=True)
    refunded_amount = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id",
            "estimate_id",
            "paid_at",
            "method",
            "currency",
            "amount",
            "refunded_amount",
            "reference",
            "received_by_name",
        ]

    def get_refunded_amount(self, obj):
        refunded = sum((r.amount for r in obj.refund_set.all()), Decimal("0.00"))
        return f"{round_money(refunded):.2f}"


class DepositCreateSerializer(serializers.Serializer):
    amount = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0.01")
    )
    method = serializers.CharField(max_length=180)
    reference = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")

    def validate_method(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Indicá el medio de pago.")
        return text


class SurgeryReportSerializer(serializers.ModelSerializer):
    surgeon_id = serializers.UUIDField(read_only=True)
    surgeon_name = serializers.CharField(source="surgeon.user.full_name", read_only=True)
    surgeon_specialty = serializers.CharField(source="surgeon.specialty", read_only=True)

    class Meta:
        model = SurgeryReport
        fields = [
            "id",
            "version",
            "surgeon_id",
            "surgeon_name",
            "surgeon_specialty",
            "started_at",
            "ended_at",
            "outcome",
            "complications",
            "aftercare",
            "signed_at",
            "amendment_reason",
        ]


class SurgeryReportCreateSerializer(serializers.Serializer):
    surgeon_id = serializers.UUIDField(required=False)
    started_at = serializers.DateTimeField()
    ended_at = serializers.DateTimeField()
    outcome = serializers.CharField(max_length=4000)
    complications = serializers.CharField(max_length=4000, required=False, allow_blank=True, default="")
    aftercare = serializers.CharField(max_length=4000, required=False, allow_blank=True, default="")
    amendment_reason = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")

    def validate_outcome(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Registrá el resultado quirúrgico.")
        return text

    def validate(self, data):
        if data["ended_at"] <= data["started_at"]:
            raise serializers.ValidationError("El fin real debe ser posterior al inicio real.")
        return data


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
    age_at_surgery = serializers.SerializerMethodField()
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
    accepted_estimate = serializers.SerializerMethodField()
    latest_estimate = serializers.SerializerMethodField()
    estimates = serializers.SerializerMethodField()
    deposit_net = serializers.SerializerMethodField()
    deposit_required = serializers.SerializerMethodField()
    deposit_covered = serializers.SerializerMethodField()
    deposits = serializers.SerializerMethodField()
    latest_report = serializers.SerializerMethodField()
    reports = serializers.SerializerMethodField()
    readiness = serializers.SerializerMethodField()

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
            "age_at_surgery",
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
            "accepted_estimate",
            "latest_estimate",
            "estimates",
            "deposit_net",
            "deposit_required",
            "deposit_covered",
            "deposits",
            "latest_report",
            "reports",
            "readiness",
        ]

    def _local(self, obj, field):
        tz = ZoneInfo(obj.clinic.timezone)
        return getattr(obj.appointment, field).astimezone(tz)

    def get_breed(self, obj):
        return obj.appointment.pet.breed.name if obj.appointment.pet.breed else ""

    def get_age_at_surgery(self, obj):
        return age_on_date(obj.appointment.pet.birth_date, self._local(obj, "starts_at").date())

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

    def _ordered_estimates(self, obj):
        return sorted(obj.estimate_set.all(), key=lambda e: e.version, reverse=True)

    def _accepted_estimate_obj(self, obj):
        for est in self._ordered_estimates(obj):
            if est.status == "accepted":
                return est
        return None

    def get_accepted_estimate(self, obj):
        est = self._accepted_estimate_obj(obj)
        return EstimateSerializer(est).data if est else None

    def get_latest_estimate(self, obj):
        rows = self._ordered_estimates(obj)
        return EstimateSerializer(rows[0]).data if rows else None

    def get_estimates(self, obj):
        return EstimateSerializer(self._ordered_estimates(obj), many=True).data

    def get_deposit_net(self, obj):
        return f"{surgery_deposit_net(obj):.2f}"

    def get_deposit_required(self, obj):
        est = self._accepted_estimate_obj(obj)
        if est is None:
            rows = self._ordered_estimates(obj)
            est = rows[0] if rows else None
        return f"{round_money(est.deposit_required):.2f}" if est else "0.00"

    def get_deposit_covered(self, obj):
        est = self._accepted_estimate_obj(obj)
        if est is None:
            return False
        return surgery_deposit_net(obj) >= est.deposit_required

    def get_deposits(self, obj):
        payments = []
        for est in obj.estimate_set.all():
            for pay in est.payment_set.all():
                if pay.kind == "deposit":
                    payments.append(pay)
        payments.sort(key=lambda p: (p.paid_at, p.created_at), reverse=True)
        return DepositSerializer(payments, many=True).data

    def _ordered_reports(self, obj):
        return sorted(obj.surgeryreport_set.all(), key=lambda r: r.version, reverse=True)

    def get_latest_report(self, obj):
        rows = self._ordered_reports(obj)
        return SurgeryReportSerializer(rows[0]).data if rows else None

    def get_reports(self, obj):
        return SurgeryReportSerializer(self._ordered_reports(obj), many=True).data

    def get_readiness(self, obj):
        preops = self._ordered_preops(obj)
        preop_fit = bool(preops and preops[0].result == "fit")
        accepted = self._accepted_estimate_obj(obj)
        estimate_accepted = accepted is not None
        deposit_covered = bool(accepted is not None and surgery_deposit_net(obj) >= accepted.deposit_required)
        confirmed = obj.confirmed_at is not None
        return {
            "preop_fit": preop_fit,
            "estimate_accepted": estimate_accepted,
            "deposit_covered": deposit_covered,
            "confirmed": confirmed,
            "ready_to_start": preop_fit and estimate_accepted and deposit_covered and confirmed,
        }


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
