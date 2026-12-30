from decimal import Decimal, ROUND_HALF_UP

from rest_framework import serializers

from .models import (
    Allocation,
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
    item_unit = serializers.CharField(source="item.unit", read_only=True)
    added_by_name = serializers.CharField(source="added_by.full_name", read_only=True)
    subtotal = serializers.SerializerMethodField()

    class Meta:
        model = OrderLine
        fields = [
            "id",
            "item_id",
            "item_code",
            "item_kind",
            "item_unit",
            "description",
            "quantity",
            "unit_price",
            "subtotal",
            "added_by_name",
            "created_at",
        ]

    def get_subtotal(self, obj):
        return f"{round_money(obj.quantity * obj.unit_price):.2f}"


class OrderLineInputSerializer(serializers.Serializer):
    item_id = serializers.UUIDField()
    description = serializers.CharField(max_length=180, required=False, allow_blank=True, default="")
    quantity = serializers.DecimalField(
        max_digits=12, decimal_places=3, min_value=Decimal("0.001"), default=Decimal("1")
    )
    unit_price = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0.00"), required=False, allow_null=True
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
        fields = ["id", "amount", "refunded_at", "reason", "authorized_by_name"]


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
    owner_id = serializers.UUIDField(read_only=True)
    owner_name = serializers.CharField(source="owner.full_name", read_only=True)
    owner_phone = serializers.CharField(source="owner.phone", read_only=True)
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
    owner_id = serializers.UUIDField(read_only=True)
    owner_name = serializers.CharField(source="owner.full_name", read_only=True)
    owner_phone = serializers.CharField(source="owner.phone", read_only=True)
    owner_document = serializers.CharField(source="owner.document", read_only=True)
    closed_by_name = serializers.SerializerMethodField()
    encounter_id = serializers.UUIDField(read_only=True, allow_null=True)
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

    def get_closed_by_name(self, obj):
        return obj.closed_by.full_name if obj.closed_by_id else ""

    def get_pet_id(self, obj):
        return str(obj.encounter.pet_id) if obj.encounter_id else None

    def get_pet_name(self, obj):
        return obj.encounter.pet.name if obj.encounter_id else ""

    def get_species(self, obj):
        return obj.encounter.pet.species.name if obj.encounter_id else ""

    def get_record_number(self, obj):
        return obj.encounter.pet.record_number if obj.encounter_id else ""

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
    owner_id = serializers.UUIDField()
    lines = OrderLineInputSerializer(many=True, min_length=1)
    close = serializers.BooleanField(required=False, default=False)
    payment = QuickPaymentInputSerializer(required=False, allow_null=True)
    issue_internal_document = serializers.BooleanField(required=False, default=False)

    def validate(self, data):
        if data.get("issue_internal_document") and not data.get("close"):
            raise serializers.ValidationError(
                "Para emitir el comprobante interno X debés cerrar la venta."
            )
        return data


class PaymentCreateSerializer(serializers.Serializer):
    owner_id = serializers.UUIDField()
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
