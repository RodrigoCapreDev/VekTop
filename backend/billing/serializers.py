from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers

from .models import (
    Allocation,
    CashMovement,
    CashRegister,
    CashSession,
    InternalDocument,
    OrderLine,
    Payment,
    Refund,
    SalesInvoice,
    ServiceOrder,
)

CENT = Decimal("0.01")


def round_money(value):
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def order_subtotal_before_discounts(order):
    total = Decimal("0.00")
    for line in order.orderline_set.all():
        sub = round_money(line.quantity * line.unit_price)
        if sub > Decimal("0.00"):
            total += sub
    return round_money(total)


def order_discount_total(order):
    total = Decimal("0.00")
    for line in order.orderline_set.all():
        sub = round_money(line.quantity * line.unit_price)
        if sub < Decimal("0.00"):
            total += abs(sub)
    return round_money(total)


def order_total(order):
    total = Decimal("0.00")
    for line in order.orderline_set.all():
        total += round_money(line.quantity * line.unit_price)
    return round_money(total)


def order_allocated(order):
    total = Decimal("0.00")
    for alloc in order.allocation_set.all():
        if alloc.reversed_at is None:
            total += alloc.amount
    return round_money(total)


def order_balance(order):
    return round_money(order_total(order) - order_allocated(order))


def payment_refunded(payment):
    total = Decimal("0.00")
    for refund in payment.refund_set.all():
        total += refund.amount
    return round_money(total)


def payment_allocated(payment):
    total = Decimal("0.00")
    for alloc in payment.allocation_set.all():
        if alloc.reversed_at is None:
            total += alloc.amount
    return round_money(total)


def payment_available(payment):
    return round_money(payment.amount - payment_refunded(payment) - payment_allocated(payment))


def order_surgery(order):
    if not order.encounter_id or not order.encounter.appointment_id:
        return None
    return getattr(order.encounter.appointment, "surgery", None)


class OrderLineSerializer(serializers.ModelSerializer):
    item_id = serializers.UUIDField(read_only=True)
    item_code = serializers.CharField(source="item.code", read_only=True)
    item_kind = serializers.CharField(source="item.kind", read_only=True)
    item_category = serializers.CharField(source="item.category", read_only=True)
    item_unit = serializers.CharField(source="item.unit", read_only=True)
    is_discount = serializers.SerializerMethodField()
    added_by_name = serializers.CharField(source="added_by.full_name", read_only=True)
    subtotal = serializers.SerializerMethodField()

    class Meta:
        model = OrderLine
        fields = [
            "id",
            "item_id",
            "item_code",
            "item_kind",
            "item_category",
            "item_unit",
            "is_discount",
            "description",
            "quantity",
            "unit_price",
            "subtotal",
            "added_by_name",
            "created_at",
        ]

    def get_is_discount(self, obj):
        return obj.item.kind == "discount" or obj.unit_price < Decimal("0.00")

    def get_subtotal(self, obj):
        return f"{round_money(obj.quantity * obj.unit_price):.2f}"


class OrderLineInputSerializer(serializers.Serializer):
    item_id = serializers.UUIDField()
    description = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")
    quantity = serializers.DecimalField(
        max_digits=12, decimal_places=3, min_value=Decimal("0.001"), default=Decimal("1")
    )
    unit_price = serializers.DecimalField(
        max_digits=16, decimal_places=2, required=False, allow_null=True
    )


class AllocationSummarySerializer(serializers.ModelSerializer):
    payment_id = serializers.UUIDField(read_only=True)
    order_id = serializers.UUIDField(read_only=True)
    payment_kind = serializers.CharField(source="payment.kind", read_only=True)
    payment_method = serializers.CharField(source="payment.method", read_only=True)
    payment_reference = serializers.CharField(source="payment.reference", read_only=True)

    class Meta:
        model = Allocation
        fields = [
            "id",
            "payment_id",
            "order_id",
            "payment_kind",
            "payment_method",
            "payment_reference",
            "amount",
            "applied_at",
            "reversed_at",
            "reversal_reason",
        ]


class RefundSerializer(serializers.ModelSerializer):
    authorized_by_name = serializers.CharField(source="authorized_by.full_name", read_only=True)

    class Meta:
        model = Refund
        fields = ["id", "cash_session_id", "amount", "refunded_at", "reason", "authorized_by_name"]


class InternalDocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = InternalDocument
        fields = [
            "id",
            "series",
            "number",
            "issued_at",
            "recipient",
            "total",
            "status",
            "void_reason",
        ]


class SalesInvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalesInvoice
        fields = [
            "id",
            "issuer_tax_id",
            "kind",
            "point_of_sale",
            "number",
            "issued_on",
            "recipient",
            "total",
            "status",
            "external_ref",
        ]


class PaymentSerializer(serializers.ModelSerializer):
    owner_id = serializers.UUIDField(read_only=True, allow_null=True)
    owner_name = serializers.SerializerMethodField()
    owner_phone = serializers.SerializerMethodField()
    estimate_id = serializers.UUIDField(read_only=True, allow_null=True)
    surgery_id = serializers.SerializerMethodField()
    surgery_label = serializers.SerializerMethodField()
    received_by_name = serializers.CharField(source="received_by.full_name", read_only=True)
    refunded_amount = serializers.SerializerMethodField()
    allocated_amount = serializers.SerializerMethodField()
    available_amount = serializers.SerializerMethodField()
    allocations = serializers.SerializerMethodField()
    refunds = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id",
            "owner_id",
            "owner_name",
            "owner_phone",
            "kind",
            "estimate_id",
            "surgery_id",
            "surgery_label",
            "cash_session_id",
            "paid_at",
            "method",
            "currency",
            "amount",
            "reference",
            "received_by_name",
            "refunded_amount",
            "allocated_amount",
            "available_amount",
            "allocations",
            "refunds",
        ]

    def get_owner_name(self, obj):
        return obj.owner.full_name if obj.owner_id else "Consumidor final"

    def get_owner_phone(self, obj):
        return obj.owner.phone if obj.owner_id else ""

    def get_surgery_id(self, obj):
        if obj.estimate_id:
            return str(obj.estimate.surgery_id)
        return None

    def get_surgery_label(self, obj):
        if obj.estimate_id:
            surgery = obj.estimate.surgery
            return f"{surgery.surgery_type.name} ({surgery.appointment.pet.name})"
        return ""

    def get_refunded_amount(self, obj):
        return f"{payment_refunded(obj):.2f}"

    def get_allocated_amount(self, obj):
        return f"{payment_allocated(obj):.2f}"

    def get_available_amount(self, obj):
        return f"{payment_available(obj):.2f}"

    def get_allocations(self, obj):
        rows = sorted(obj.allocation_set.all(), key=lambda a: a.applied_at, reverse=True)
        return AllocationSummarySerializer(rows, many=True).data

    def get_refunds(self, obj):
        rows = sorted(obj.refund_set.all(), key=lambda r: r.refunded_at, reverse=True)
        return RefundSerializer(rows, many=True).data


class ServiceOrderSerializer(serializers.ModelSerializer):
    kind = serializers.SerializerMethodField()
    owner_id = serializers.UUIDField(read_only=True, allow_null=True)
    owner_name = serializers.SerializerMethodField()
    owner_phone = serializers.SerializerMethodField()
    owner_document = serializers.SerializerMethodField()
    closed_by_name = serializers.SerializerMethodField()
    encounter_id = serializers.UUIDField(read_only=True, allow_null=True)
    encounter_status = serializers.SerializerMethodField()
    pet_id = serializers.SerializerMethodField()
    pet_name = serializers.SerializerMethodField()
    species = serializers.SerializerMethodField()
    record_number = serializers.SerializerMethodField()
    veterinarian_name = serializers.SerializerMethodField()
    surgery_id = serializers.SerializerMethodField()
    surgery_type_name = serializers.SerializerMethodField()
    accepted_estimate_id = serializers.SerializerMethodField()
    accepted_estimate_total = serializers.SerializerMethodField()
    estimate_diff = serializers.SerializerMethodField()
    lines = serializers.SerializerMethodField()
    subtotal_before_discounts = serializers.SerializerMethodField()
    discount_total = serializers.SerializerMethodField()
    total = serializers.SerializerMethodField()
    allocations = serializers.SerializerMethodField()
    allocated_total = serializers.SerializerMethodField()
    balance = serializers.SerializerMethodField()
    payment_status = serializers.SerializerMethodField()
    internal_documents = serializers.SerializerMethodField()
    active_internal_document = serializers.SerializerMethodField()
    sales_invoices = serializers.SerializerMethodField()
    active_sales_invoice = serializers.SerializerMethodField()
    available_deposits = serializers.SerializerMethodField()

    class Meta:
        model = ServiceOrder
        fields = [
            "id",
            "kind",
            "status",
            "currency",
            "created_at",
            "closed_at",
            "closed_by_name",
            "owner_id",
            "owner_name",
            "owner_phone",
            "owner_document",
            "encounter_id",
            "encounter_status",
            "pet_id",
            "pet_name",
            "species",
            "record_number",
            "veterinarian_name",
            "surgery_id",
            "surgery_type_name",
            "accepted_estimate_id",
            "accepted_estimate_total",
            "estimate_diff",
            "lines",
            "subtotal_before_discounts",
            "discount_total",
            "total",
            "allocations",
            "allocated_total",
            "balance",
            "payment_status",
            "internal_documents",
            "active_internal_document",
            "sales_invoices",
            "active_sales_invoice",
            "available_deposits",
        ]

    def get_kind(self, obj):
        if obj.encounter_id is None:
            return "counter"
        return obj.encounter.kind

    def get_owner_name(self, obj):
        return obj.owner.full_name if obj.owner_id else "Consumidor final"

    def get_owner_phone(self, obj):
        return obj.owner.phone if obj.owner_id else ""

    def get_owner_document(self, obj):
        return obj.owner.document if obj.owner_id else ""

    def get_closed_by_name(self, obj):
        return obj.closed_by.full_name if obj.closed_by_id else ""

    def get_encounter_status(self, obj):
        return obj.encounter.status if obj.encounter_id else None

    def get_pet_id(self, obj):
        pet_id = obj.encounter.pet_id if obj.encounter_id else obj.counter_pet_id
        return str(pet_id) if pet_id else None

    def get_pet_name(self, obj):
        pet = obj.encounter.pet if obj.encounter_id else obj.counter_pet
        return pet.name if pet else ""

    def get_species(self, obj):
        pet = obj.encounter.pet if obj.encounter_id else obj.counter_pet
        return pet.species.name if pet else ""

    def get_record_number(self, obj):
        pet = obj.encounter.pet if obj.encounter_id else obj.counter_pet
        return pet.record_number if pet else ""

    def get_veterinarian_name(self, obj):
        return obj.encounter.veterinarian.user.full_name if obj.encounter_id else ""

    def get_surgery_id(self, obj):
        surgery = order_surgery(obj)
        return str(surgery.id) if surgery else None

    def get_surgery_type_name(self, obj):
        surgery = order_surgery(obj)
        return surgery.surgery_type.name if surgery else ""

    def _accepted_estimate(self, obj):
        surgery = order_surgery(obj)
        if not surgery:
            return None
        return next((e for e in surgery.estimate_set.all() if e.status == "accepted"), None)

    def _estimate_total(self, est):
        total = Decimal("0.00")
        for line in est.estimateline_set.all():
            total += round_money(line.quantity * line.unit_price)
        return round_money(total)

    def get_accepted_estimate_id(self, obj):
        est = self._accepted_estimate(obj)
        return str(est.id) if est else None

    def get_accepted_estimate_total(self, obj):
        est = self._accepted_estimate(obj)
        return f"{self._estimate_total(est):.2f}" if est else None

    def get_estimate_diff(self, obj):
        est = self._accepted_estimate(obj)
        if not est:
            return None
        diff = round_money(order_total(obj) - self._estimate_total(est))
        return f"{diff:.2f}"

    def get_lines(self, obj):
        rows = sorted(obj.orderline_set.all(), key=lambda line: (line.created_at, line.id))
        return OrderLineSerializer(rows, many=True).data

    def get_subtotal_before_discounts(self, obj):
        return f"{order_subtotal_before_discounts(obj):.2f}"

    def get_discount_total(self, obj):
        return f"{order_discount_total(obj):.2f}"

    def get_total(self, obj):
        return f"{order_total(obj):.2f}"

    def get_allocations(self, obj):
        rows = sorted(obj.allocation_set.all(), key=lambda a: a.applied_at, reverse=True)
        return AllocationSummarySerializer(rows, many=True).data

    def get_allocated_total(self, obj):
        return f"{order_allocated(obj):.2f}"

    def get_balance(self, obj):
        return f"{order_balance(obj):.2f}"

    def get_payment_status(self, obj):
        if obj.status == "void":
            return "void"
        total = order_total(obj)
        allocated = order_allocated(obj)
        if total == Decimal("0.00"):
            return "no_charge" if obj.status == "closed" else "unpaid"
        if allocated >= total:
            return "paid"
        if allocated > Decimal("0.00"):
            return "partial"
        return "unpaid"

    def get_internal_documents(self, obj):
        rows = sorted(obj.internaldocument_set.all(), key=lambda d: d.issued_at, reverse=True)
        return InternalDocumentSerializer(rows, many=True).data

    def get_active_internal_document(self, obj):
        doc = next((d for d in obj.internaldocument_set.all() if d.status == "issued"), None)
        return InternalDocumentSerializer(doc).data if doc else None

    def get_sales_invoices(self, obj):
        rows = sorted(obj.salesinvoice_set.all(), key=lambda i: (i.issued_on, i.created_at), reverse=True)
        return SalesInvoiceSerializer(rows, many=True).data

    def get_active_sales_invoice(self, obj):
        inv = next((i for i in obj.salesinvoice_set.all() if i.status == "issued"), None)
        return SalesInvoiceSerializer(inv).data if inv else None

    def get_available_deposits(self, obj):
        surgery = order_surgery(obj)
        if not surgery:
            return []
        deposits = []
        for est in surgery.estimate_set.all():
            for pay in est.payment_set.all():
                if pay.kind != "deposit":
                    continue
                avail = payment_available(pay)
                if avail > Decimal("0.00"):
                    deposits.append(
                        {
                            "id": str(pay.id),
                            "method": pay.method,
                            "reference": pay.reference,
                            "paid_at": pay.paid_at,
                            "amount": f"{pay.amount:.2f}",
                            "available_amount": f"{avail:.2f}",
                        }
                    )
        return deposits


class QuickPaymentInputSerializer(serializers.Serializer):
    method = serializers.CharField(max_length=180)
    amount = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0.01"), required=False, allow_null=True
    )
    reference = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")

    def validate_method(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Indicá el medio de pago.")
        return text


class CounterOrderCreateSerializer(serializers.Serializer):
    pet_id = serializers.UUIDField(required=False)
    owner_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    recipient = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")
    lines = OrderLineInputSerializer(many=True, min_length=1)
    close = serializers.BooleanField(required=False, default=False)
    payment = QuickPaymentInputSerializer(required=False, allow_null=True)
    payments = QuickPaymentInputSerializer(many=True, required=False, default=list)
    issue_internal_document = serializers.BooleanField(required=False, default=False)

    def validate(self, data):
        if data.get("issue_internal_document") and not data.get("close"):
            raise serializers.ValidationError(
                "Para emitir el comprobante interno X debés cerrar la venta."
            )
        return data


class CheckoutOrderInputSerializer(serializers.Serializer):
    close = serializers.BooleanField(required=False, default=False)
    reason = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")
    payments = QuickPaymentInputSerializer(many=True, required=False, default=list)
    issue_internal_document = serializers.BooleanField(required=False, default=False)
    recipient = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")


class PaymentCreateSerializer(serializers.Serializer):
    owner_id = serializers.UUIDField(required=False, allow_null=True, default=None)
    amount = serializers.DecimalField(max_digits=16, decimal_places=2, min_value=Decimal("0.01"))
    method = serializers.CharField(max_length=180)
    reference = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")
    order_id = serializers.UUIDField(required=False, allow_null=True)

    def validate_method(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Indicá el medio de pago.")
        return text


class AllocateInputSerializer(serializers.Serializer):
    order_id = serializers.UUIDField()
    amount = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0.01"), required=False, allow_null=True
    )


class ReasonInputSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=1000)

    def validate_reason(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Indicá el motivo de la operación.")
        return text


class CloseOrderInputSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")


class RefundInputSerializer(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=16, decimal_places=2, min_value=Decimal("0.01"))
    reason = serializers.CharField(max_length=1000)

    def validate_reason(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Indicá el motivo de la devolución.")
        return text


class InternalDocumentInputSerializer(serializers.Serializer):
    recipient = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")


class SalesInvoiceInputSerializer(serializers.Serializer):
    issuer_tax_id = serializers.CharField(max_length=180)
    kind = serializers.CharField(max_length=180)
    point_of_sale = serializers.CharField(max_length=180)
    number = serializers.CharField(max_length=180)
    issued_on = serializers.DateField(required=False, allow_null=True)
    recipient = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")
    total = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0.00"), required=False, allow_null=True
    )
    external_ref = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")

    def validate(self, data):
        for key in ("issuer_tax_id", "kind", "point_of_sale", "number"):
            cleaned = data[key].strip()
            if not cleaned:
                raise serializers.ValidationError("Completá CUIT, tipo, punto de venta y número.")
            data[key] = cleaned
        return data


def compute_cash_session_summary(session, until=None):
    window_end = session.closed_at or until or timezone.now()
    # Legacy and demo payments predate explicit assignments. Only Principal owns that window.
    belongs = Q(cash_session=session)
    if session.name.casefold() == "principal" and session.register.kind == CashRegister.Kind.DAILY:
        belongs |= Q(cash_session__isnull=True)
    payments = list(
        Payment.objects.filter(
            belongs,
            clinic_id=session.clinic_id,
            paid_at__gte=session.opened_at,
            paid_at__lte=window_end,
        )
    )
    refunds = list(
        Refund.objects.filter(
            belongs,
            clinic_id=session.clinic_id,
            refunded_at__gte=session.opened_at,
            refunded_at__lte=window_end,
        ).select_related("payment")
    )
    movements = list(session.cashmovement_set.all())

    methods = {}

    def bucket(method_name):
        label = (method_name or "Otro").strip() or "Otro"
        key = label.lower()
        if key not in methods:
            methods[key] = {
                "method": label,
                "is_cash": key == "efectivo",
                "payments": Decimal("0.00"),
                "deposits": Decimal("0.00"),
                "refunds": Decimal("0.00"),
                "movements_in": Decimal("0.00"),
                "movements_out": Decimal("0.00"),
                "count": 0,
            }
        return methods[key]

    for pay in payments:
        row = bucket(pay.method)
        if pay.kind == "deposit":
            row["deposits"] += pay.amount
        else:
            row["payments"] += pay.amount
        row["count"] += 1

    for ref in refunds:
        row = bucket(ref.payment.method)
        row["refunds"] += ref.amount

    cash_in = Decimal("0.00")
    cash_out = Decimal("0.00")
    non_cash_in = Decimal("0.00")
    non_cash_out = Decimal("0.00")
    for mov in movements:
        mov_method = (mov.method or "Efectivo").strip() or "Efectivo"
        if mov_method.lower() == "efectivo":
            if mov.kind == "in":
                cash_in += mov.amount
            else:
                cash_out += mov.amount
        else:
            row = bucket(mov_method)
            if mov.kind == "in":
                non_cash_in += mov.amount
                row["movements_in"] += mov.amount
            else:
                non_cash_out += mov.amount
                row["movements_out"] += mov.amount
            row["count"] += 1

    by_method = []
    cash_payments_net = Decimal("0.00")
    non_cash_payments_net = Decimal("0.00")
    for row in sorted(methods.values(), key=lambda r: (not r["is_cash"], r["method"].lower())):
        payments_net = round_money(row["payments"] + row["deposits"] - row["refunds"])
        net = round_money(payments_net + row["movements_in"] - row["movements_out"])
        if row["is_cash"]:
            cash_payments_net += payments_net
        else:
            non_cash_payments_net += payments_net
        by_method.append(
            {
                "method": row["method"],
                "is_cash": row["is_cash"],
                "payments": f"{round_money(row['payments']):.2f}",
                "deposits": f"{round_money(row['deposits']):.2f}",
                "refunds": f"{round_money(row['refunds']):.2f}",
                "movements_in": f"{round_money(row['movements_in']):.2f}",
                "movements_out": f"{round_money(row['movements_out']):.2f}",
                "net": f"{net:.2f}",
                "count": row["count"],
            }
        )

    cash_in = round_money(cash_in)
    cash_out = round_money(cash_out)
    non_cash_in = round_money(non_cash_in)
    non_cash_out = round_money(non_cash_out)
    expected_cash = round_money(session.opening_amount + cash_payments_net + cash_in - cash_out)
    expected_non_cash = round_money(non_cash_payments_net + non_cash_in - non_cash_out)
    expected_total = round_money(expected_cash + expected_non_cash)
    net_collected = round_money(cash_payments_net + non_cash_payments_net)

    return {
        "by_method": by_method,
        "payments_count": len(payments),
        "refunds_count": len(refunds),
        "cash_payments_net": f"{round_money(cash_payments_net):.2f}",
        "cash_in": f"{cash_in:.2f}",
        "cash_out": f"{cash_out:.2f}",
        "non_cash_in": f"{non_cash_in:.2f}",
        "non_cash_out": f"{non_cash_out:.2f}",
        "net_collected": f"{net_collected:.2f}",
        "expected_cash": f"{expected_cash:.2f}",
        "expected_non_cash": f"{expected_non_cash:.2f}",
        "expected_total": f"{expected_total:.2f}",
    }


class CashMovementSerializer(serializers.ModelSerializer):
    recorded_by_name = serializers.CharField(source="recorded_by.full_name", read_only=True)

    class Meta:
        model = CashMovement
        fields = [
            "id",
            "transfer_id",
            "change_left",
            "kind",
            "method",
            "category",
            "reference",
            "amount",
            "description",
            "occurred_at",
            "recorded_by_name",
        ]


class CashSessionSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    register_kind = serializers.CharField(source="register.kind", read_only=True)
    opened_by_name = serializers.CharField(source="opened_by.full_name", read_only=True)
    closed_by_name = serializers.SerializerMethodField()
    supports_opening_transfer = serializers.SerializerMethodField()
    is_previous_day = serializers.SerializerMethodField()
    movements = serializers.SerializerMethodField()
    summary = serializers.SerializerMethodField()
    expected_cash = serializers.SerializerMethodField()
    expected_non_cash = serializers.SerializerMethodField()
    expected_total = serializers.SerializerMethodField()

    class Meta:
        model = CashSession
        fields = [
            "id",
            "name",
            "branch_name",
            "business_date",
            "status",
            "is_previous_day",
            "register_id",
            "register_kind",
            "supports_opening_transfer",
            "opened_at",
            "opened_by_name",
            "opening_amount",
            "opening_notes",
            "closed_at",
            "closed_by_name",
            "counted_cash",
            "expected_cash",
            "expected_non_cash",
            "expected_total",
            "difference",
            "closing_notes",
            "summary",
            "movements",
        ]

    def _summary(self, obj):
        if obj.status == "closed" and obj.summary_snapshot:
            return obj.summary_snapshot
        cache_attr = "_computed_summary"
        if not hasattr(obj, cache_attr):
            setattr(obj, cache_attr, compute_cash_session_summary(obj))
        return getattr(obj, cache_attr)

    def get_closed_by_name(self, obj):
        return obj.closed_by.full_name if obj.closed_by_id else ""

    def get_encounter_status(self, obj):
        return obj.encounter.status if obj.encounter_id else None

    def get_supports_opening_transfer(self, obj):
        return True

    def get_is_previous_day(self, obj):
        if obj.status != "open":
            return False
        if obj.register.kind == CashRegister.Kind.PERIODIC:
            return False
        today = timezone.now().astimezone(ZoneInfo(obj.clinic.timezone)).date()
        return obj.business_date < today

    def get_movements(self, obj):
        rows = sorted(obj.cashmovement_set.all(), key=lambda m: m.occurred_at, reverse=True)
        return CashMovementSerializer(rows, many=True).data

    def get_summary(self, obj):
        return self._summary(obj)

    def get_expected_cash(self, obj):
        if obj.status == "closed" and obj.expected_cash is not None:
            return f"{obj.expected_cash:.2f}"
        return self._summary(obj)["expected_cash"]

    def get_expected_non_cash(self, obj):
        if obj.status == "closed" and obj.expected_non_cash is not None:
            return f"{obj.expected_non_cash:.2f}"
        return self._summary(obj)["expected_non_cash"]

    def get_expected_total(self, obj):
        if obj.status == "closed" and obj.expected_total is not None:
            return f"{obj.expected_total:.2f}"
        return self._summary(obj)["expected_total"]


class CashSessionOpenSerializer(serializers.Serializer):
    register_id = serializers.UUIDField(required=False)
    source_session_id = serializers.UUIDField(required=False)
    name = serializers.CharField(max_length=60, default="Principal")
    business_date = serializers.DateField(required=False, allow_null=True)
    opening_amount = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0.00"), default=Decimal("0.00")
    )
    opening_notes = serializers.CharField(
        max_length=1000, required=False, allow_blank=True, default=""
    )


class CashMovementInputSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=[("in", "Ingreso"), ("out", "Egreso")])
    method = serializers.CharField(max_length=60, required=False, default="Efectivo")
    category = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    reference = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    amount = serializers.DecimalField(max_digits=16, decimal_places=2, min_value=Decimal("0.01"))
    description = serializers.CharField(max_length=240)

    def validate_method(self, value):
        text = " ".join((value or "").split())
        if not text:
            raise serializers.ValidationError("Elegí el medio de pago del movimiento.")
        return text

    def validate_category(self, value):
        return " ".join((value or "").split())

    def validate_reference(self, value):
        return " ".join((value or "").split())

    def validate_description(self, value):
        text = value.strip()
        if not text:
            raise serializers.ValidationError("Describí el concepto del movimiento.")
        return text


class CashSessionCloseSerializer(serializers.Serializer):
    reviewed_cash = serializers.DecimalField(max_digits=16, decimal_places=2, required=False)
    counted_cash = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0.00")
    )
    closing_notes = serializers.CharField(
        max_length=1000, required=False, allow_blank=True, default=""
    )
