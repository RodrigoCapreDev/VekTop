from decimal import Decimal
from zoneinfo import ZoneInfo

from django.db import IntegrityError, transaction
from django.db.models import BigIntegerField, Count, Max, Value
from django.db.models.functions import Cast
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from accounts.models import AuditEvent, User
from appointments.views import parse_uuid_param
from catalog.models import Estimate, EstimateLine, Item
from clinical.models import Encounter
from clinics.models import Clinic
from clinics.views import active_branch
from patients.models import Owner, Pet
from .registers import payment_session, session_requires_close, transfer_cash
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
from .serializers import (
    AllocateInputSerializer,
    CashMovementInputSerializer,
    CashSessionCloseSerializer,
    CashSessionOpenSerializer,
    CashSessionSerializer,
    CheckoutOrderInputSerializer,
    CloseOrderInputSerializer,
    CounterOrderCreateSerializer,
    InternalDocumentInputSerializer,
    OrderLineInputSerializer,
    PaymentCreateSerializer,
    PaymentSerializer,
    ReasonInputSerializer,
    RefundInputSerializer,
    SalesInvoiceInputSerializer,
    ServiceOrderSerializer,
    compute_cash_session_summary,
    order_balance,
    order_surgery,
    order_total,
    payment_available,
    round_money,
)

UUID_REGEX = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
INTERNAL_DOC_SERIES = "X-0001"


def require_cashier(user):
    if user.role not in (User.Role.ADMIN, User.Role.RECEPTIONIST):
        raise PermissionDenied("Solo recepción o administración pueden operar en caja.")


def require_admin(user):
    if user.role != User.Role.ADMIN:
        raise PermissionDenied("Solo administración puede autorizar esta operación.")


def clinic_today(clinic):
    return timezone.now().astimezone(ZoneInfo(clinic.timezone)).date()


KIND_LABELS = {
    "service": "Servicios",
    "supply": "Insumos",
    "product": "Productos",
}


def order_totals_from_db(order):
    lines = list(OrderLine.objects.filter(order=order).select_related("item"))
    total = round_money(
        sum((round_money(line.quantity * line.unit_price) for line in lines), Decimal("0.00"))
    )
    allocated = round_money(
        sum(
            (a.amount for a in Allocation.objects.filter(order=order, reversed_at__isnull=True)),
            Decimal("0.00"),
        )
    )
    return lines, total, allocated, round_money(total - allocated)


def create_order_line(clinic, order, line_data, actor):
    try:
        item = Item.objects.get(pk=line_data["item_id"], clinic=clinic, active=True)
    except Item.DoesNotExist:
        raise serializers.ValidationError("El ítem seleccionado no está disponible en el catálogo.")
    description = (line_data.get("description") or "").strip() or item.name
    quantity = line_data["quantity"]

    if item.kind == "discount":
        existing_lines, current_total, current_allocated, _ = order_totals_from_db(order)
        raw_price = line_data.get("unit_price")
        if raw_price is not None:
            discount_mag = abs(round_money(raw_price))
        elif item.discount_percent is not None:
            base = Decimal("0.00")
            for existing in existing_lines:
                sub = round_money(existing.quantity * existing.unit_price)
                if sub <= Decimal("0.00"):
                    continue
                if item.applies_to_kind and existing.item.kind != item.applies_to_kind:
                    continue
                base += sub
            if base <= Decimal("0.00"):
                target_label = KIND_LABELS.get(item.applies_to_kind, "consumos")
                raise serializers.ValidationError(
                    f"No hay ítems de tipo {target_label} en la comanda sobre los cuales aplicar este descuento."
                )
            discount_mag = round_money(base * item.discount_percent / Decimal("100"))
        else:
            discount_mag = abs(round_money(item.current_price))

        if discount_mag <= Decimal("0.00"):
            raise serializers.ValidationError("El importe del descuento debe ser mayor a cero.")

        unit_price = -discount_mag
        line_sub = round_money(quantity * unit_price)
        next_total = round_money(current_total + line_sub)
        if next_total < Decimal("0.00"):
            raise serializers.ValidationError(
                f"El descuento (${abs(line_sub):,.2f}) supera el total actual de la comanda (${current_total:,.2f})."
            )
        if next_total < current_allocated:
            raise serializers.ValidationError(
                "El descuento dejaría un total menor al importe ya cobrado. Revertí primero la imputación."
            )
    else:
        unit_price = (
            round_money(line_data["unit_price"])
            if line_data.get("unit_price") is not None
            else item.current_price
        )
        if unit_price < Decimal("0.00"):
            raise serializers.ValidationError(
                "El precio unitario no puede ser negativo. Para descontar, usá un ítem de tipo Descuento."
            )

    return OrderLine.objects.create(
        clinic=clinic,
        order=order,
        item=item,
        description=description,
        quantity=quantity,
        unit_price=unit_price,
        added_by=actor,
    )


def apply_order_payments(clinic, order, payment_entries, actor, session):
    if not payment_entries:
        return []
    if order.status == "void":
        raise serializers.ValidationError("No se pueden registrar cobros en una operación anulada.")

    _, _, _, balance = order_totals_from_db(order)
    if balance <= Decimal("0.00"):
        raise serializers.ValidationError("La operación ya está completamente saldada.")

    resolved = []
    for idx, entry in enumerate(payment_entries):
        raw_amount = entry.get("amount")
        if raw_amount is None:
            if len(payment_entries) == 1:
                amt = balance
            else:
                raise serializers.ValidationError(
                    f"Indicá el importe de cada medio de pago (falta el monto en el medio #{idx + 1})."
                )
        else:
            amt = round_money(raw_amount)
        if amt <= Decimal("0.00"):
            raise serializers.ValidationError("Cada medio de pago debe tener un importe mayor a cero.")
        resolved.append(
            {
                "method": entry["method"],
                "amount": amt,
                "reference": (entry.get("reference") or "").strip(),
            }
        )

    total_planned = round_money(sum((r["amount"] for r in resolved), Decimal("0.00")))
    if total_planned > balance:
        raise serializers.ValidationError(
            f"La suma de los medios de pago (${total_planned:,.2f}) supera el saldo pendiente (${balance:,.2f})."
        )

    created_payments = []
    for row in resolved:
        payment = Payment.objects.create(
            cash_session=session,
            clinic=clinic,
            owner=order.owner,
            estimate=None,
            kind="payment",
            paid_at=timezone.now(),
            method=row["method"],
            currency=order.currency,
            amount=row["amount"],
            reference=row["reference"],
            received_by=actor,
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=actor,
            action="billing.payment.create",
            entity="Payment",
            entity_id=payment.pk,
        )
        allocate_payment_to_order(clinic, payment, order, row["amount"], actor)
        created_payments.append(payment)
    return created_payments


def allocate_payment_to_order(clinic, payment, order, amount, actor):
    if order.clinic_id != payment.clinic_id:
        raise serializers.ValidationError("El pago y la comanda pertenecen a clínicas distintas.")
    if order.owner_id != payment.owner_id:
        raise serializers.ValidationError("El pago corresponde a otro cliente.")
    if order.currency != payment.currency:
        raise serializers.ValidationError("La moneda del pago no coincide con la de la comanda.")
    if order.status == "void":
        raise serializers.ValidationError("No se puede imputar un pago a una comanda anulada.")

    if payment.kind == "deposit":
        if not payment.estimate_id:
            raise serializers.ValidationError("La seña no tiene presupuesto asociado.")
        if (
            not order.encounter_id
            or order.encounter.appointment_id != payment.estimate.surgery.appointment_id
        ):
            raise serializers.ValidationError(
                "Una seña quirúrgica solo puede aplicarse a la comanda de su misma cirugía."
            )

    available = payment_available(payment)
    if available <= Decimal("0.00"):
        raise serializers.ValidationError("Este pago no tiene saldo disponible para aplicar.")
    balance = order_balance(order)
    if balance <= Decimal("0.00"):
        raise serializers.ValidationError("La comanda ya está completamente saldada.")

    target = round_money(amount) if amount is not None else min(available, balance)
    if target <= Decimal("0.00"):
        raise serializers.ValidationError("El importe a imputar debe ser mayor a cero.")
    if target > available:
        raise serializers.ValidationError(
            f"El importe supera el saldo disponible del pago (${available:,.2f})."
        )
    if target > balance:
        raise serializers.ValidationError(
            f"El importe supera el saldo pendiente de la comanda (${balance:,.2f})."
        )

    alloc = Allocation.objects.create(
        clinic=clinic,
        payment=payment,
        order=order,
        amount=target,
        applied_at=timezone.now(),
    )
    AuditEvent.objects.create(
        clinic=clinic,
        actor=actor,
        action="billing.allocation.create",
        entity="Allocation",
        entity_id=alloc.pk,
    )
    return alloc


def order_recipient_default(order):
    return order.owner.full_name if order.owner_id else "Consumidor final"


def issue_internal_document_for_order(clinic, order, recipient, actor):
    if order.status != "closed":
        raise serializers.ValidationError("Cerrá la comanda antes de emitir un comprobante interno.")
    if order.internaldocument_set.filter(status="issued").exists():
        raise serializers.ValidationError("La comanda ya tiene un comprobante interno X vigente.")

    last = (
        InternalDocument.objects.filter(
            clinic=clinic, series=INTERNAL_DOC_SERIES, number__regex=r"^[0-9]{1,15}$"
        ).aggregate(last=Max(Cast("number", BigIntegerField())))["last"]
        or 0
    )
    doc = InternalDocument.objects.create(
        clinic=clinic,
        order=order,
        series=INTERNAL_DOC_SERIES,
        number=f"{last + 1:08d}",
        issued_at=timezone.now(),
        recipient=(recipient or "").strip() or order_recipient_default(order),
        total=order_total(order),
        status="issued",
    )
    AuditEvent.objects.create(
        clinic=clinic,
        actor=actor,
        action="billing.internal_document.issue",
        entity="InternalDocument",
        entity_id=doc.pk,
    )
    return doc


class ServiceOrderViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = ServiceOrderSerializer
    lookup_value_regex = UUID_REGEX

    def check_permissions(self, request):
        super().check_permissions(request)
        if not request.user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")

    def base_queryset(self):
        return (
            ServiceOrder.objects.for_user(self.request.user)
            .select_related(
                "owner",
                "closed_by",
                "counter_pet__species",
                "encounter__pet__species",
                "encounter__veterinarian__user",
                "encounter__appointment__surgery__surgery_type",
            )
            .prefetch_related(
                "orderline_set__item",
                "orderline_set__added_by",
                "allocation_set__payment",
                "internaldocument_set",
                "salesinvoice_set",
                "encounter__appointment__surgery__estimate_set__estimateline_set__item",
                "encounter__appointment__surgery__estimate_set__payment_set__allocation_set",
                "encounter__appointment__surgery__estimate_set__payment_set__refund_set",
            )
        )

    def get_queryset(self):
        qs = self.base_queryset()
        status_param = (self.request.query_params.get("status") or "").strip()
        if status_param in ("open", "closed", "void"):
            qs = qs.filter(status=status_param)
        owner_id = (self.request.query_params.get("owner_id") or "").strip()
        if owner_id:
            qs = qs.filter(owner_id=parse_uuid_param(owner_id, "Cliente inválido."))
        encounter_id = (self.request.query_params.get("encounter_id") or "").strip()
        if encounter_id:
            qs = qs.filter(encounter_id=parse_uuid_param(encounter_id, "Atención inválida."))
        kind = (self.request.query_params.get("kind") or "").strip()
        if kind == "counter":
            qs = qs.filter(encounter__isnull=True)
        elif kind in ("consultation", "surgery"):
            qs = qs.filter(encounter__kind=kind)
        return qs.order_by("-created_at", "id")

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        require_cashier(request.user)
        serializer = CounterOrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        owner = None
        if data.get("owner_id"):
            try:
                owner = Owner.objects.for_user(request.user).get(pk=data["owner_id"], active=True)
            except Owner.DoesNotExist:
                raise serializers.ValidationError("El cliente seleccionado no está disponible.")

        pet = None
        if data.get("pet_id"):
            pet = Pet.objects.for_user(request.user).select_for_update().filter(
                pk=data["pet_id"], owner=owner, active=True, deceased_on__isnull=True
            ).first()
            if not owner or not pet:
                raise serializers.ValidationError("El paciente no está disponible para este cliente.")

        order = ServiceOrder.objects.create(
            clinic=clinic, owner=owner, counter_pet=pet, encounter=None, status="open", currency="ARS"
        )
        # Procesamos primero ítems regulares y luego descuentos para que los % calculen sobre la base.
        item_ids = [line["item_id"] for line in data["lines"]]
        kinds_by_id = dict(
            Item.objects.filter(clinic=clinic, pk__in=item_ids).values_list("pk", "kind")
        )
        ordered_lines = sorted(
            data["lines"], key=lambda row: 1 if kinds_by_id.get(row["item_id"]) == "discount" else 0
        )
        for line_data in ordered_lines:
            create_order_line(clinic, order, line_data, request.user)

        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.order.create_counter",
            entity="ServiceOrder",
            entity_id=order.pk,
        )

        if data.get("close"):
            _, total, _, _ = order_totals_from_db(order)
            if total == Decimal("0.00"):
                raise serializers.ValidationError(
                    "Una venta de mostrador cerrada debe tener un importe mayor a cero."
                )
            order.status = "closed"
            order.closed_at = timezone.now()
            order.closed_by = request.user
            order.save(update_fields=["status", "closed_at", "closed_by", "updated_at"])

        payment_entries = list(data.get("payments") or [])
        if not payment_entries and data.get("payment"):
            payment_entries = [data["payment"]]
        if payment_entries:
            apply_order_payments(clinic, order, payment_entries, request.user, payment_session(clinic, request.data))

        if data.get("issue_internal_document"):
            issue_internal_document_for_order(
                clinic,
                order,
                (data.get("recipient") or "").strip() or order_recipient_default(order),
                request.user,
            )

        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="lines")
    @transaction.atomic
    def add_line(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = self.get_object()
        if order.status != "open":
            raise serializers.ValidationError("Solo podés agregar consumos en una comanda abierta.")
        serializer = OrderLineInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        create_order_line(clinic, order, serializer.validated_data, request.user)
        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data, status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=["delete"],
        url_path=rf"lines/(?P<line_id>{UUID_REGEX})",
    )
    @transaction.atomic
    def delete_line(self, request, pk=None, line_id=None):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = self.get_object()
        if order.status != "open":
            raise serializers.ValidationError("No se pueden quitar líneas de una comanda cerrada.")
        try:
            line = order.orderline_set.get(pk=line_id)
        except OrderLine.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        line_sub = round_money(line.quantity * line.unit_price)
        _, current_total, current_allocated, _ = order_totals_from_db(order)
        remaining_total = round_money(current_total - line_sub)
        if remaining_total < Decimal("0.00"):
            raise serializers.ValidationError(
                "No podés quitar esta línea porque quedaría un total negativo por un descuento aplicado. Quitá primero el descuento."
            )
        if remaining_total < current_allocated:
            raise serializers.ValidationError(
                "No podés quitar esta línea porque las imputaciones ya cubren un importe mayor. "
                "Revertí primero la imputación."
            )
        line.delete()
        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data)

    @action(detail=True, methods=["post"], url_path="import-estimate")
    @transaction.atomic
    def import_estimate(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = self.get_object()
        if order.status != "open":
            raise serializers.ValidationError("Solo podés importar líneas en una comanda abierta.")
        if order.orderline_set.exists():
            raise serializers.ValidationError(
                "La comanda ya tiene renglones cargados. Revisalos manualmente."
            )
        surgery = order_surgery(order)
        if not surgery:
            raise serializers.ValidationError("Esta comanda no corresponde a una cirugía.")
        estimate = surgery.estimate_set.filter(status="accepted").first()
        if not estimate:
            raise serializers.ValidationError("La cirugía no tiene un presupuesto aceptado.")
        for est_line in estimate.estimateline_set.select_related("item").all():
            OrderLine.objects.create(
                clinic=clinic,
                order=order,
                item=est_line.item,
                description=est_line.description,
                quantity=est_line.quantity,
                unit_price=est_line.unit_price,
                added_by=request.user,
            )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.order.import_estimate",
            entity="ServiceOrder",
            entity_id=order.pk,
        )
        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data)

    @action(detail=True, methods=["post"], url_path="close")
    @transaction.atomic
    def close_order(self, request, pk=None):
        require_cashier(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = self.get_object()
        if order.status != "open":
            raise serializers.ValidationError("La comanda ya no está abierta.")
        serializer = CloseOrderInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reason = serializer.validated_data["reason"].strip()
        total = order_total(order)
        if total == Decimal("0.00") and not reason:
            raise serializers.ValidationError("Un cierre sin cargo requiere indicar un motivo.")
        order.status = "closed"
        order.closed_at = timezone.now()
        order.closed_by = request.user
        order.save(update_fields=["status", "closed_at", "closed_by", "updated_at"])
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.order.close",
            entity="ServiceOrder",
            entity_id=order.pk,
            reason=reason,
        )
        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data)

    @action(detail=True, methods=["post"], url_path="checkout")
    @transaction.atomic
    def checkout_order(self, request, pk=None):
        require_cashier(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = (
            ServiceOrder.objects.select_for_update(of=("self",))
            .select_related("owner")
            .get(pk=self.get_object().pk)
        )
        if order.status == "void":
            raise serializers.ValidationError("No se puede facturar ni cobrar una operación anulada.")

        serializer = CheckoutOrderInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if data.get("close") and order.status == "open":
            reason = (data.get("reason") or "").strip()
            _, total, _, _ = order_totals_from_db(order)
            if total == Decimal("0.00") and not reason:
                raise serializers.ValidationError("Un cierre sin cargo requiere indicar un motivo.")
            order.status = "closed"
            order.closed_at = timezone.now()
            order.closed_by = request.user
            order.save(update_fields=["status", "closed_at", "closed_by", "updated_at"])
            AuditEvent.objects.create(
                clinic=clinic,
                actor=request.user,
                action="billing.order.close",
                entity="ServiceOrder",
                entity_id=order.pk,
                reason=reason,
            )

        payment_entries = list(data.get("payments") or [])
        if payment_entries:
            apply_order_payments(clinic, order, payment_entries, request.user, payment_session(clinic, request.data))

        if data.get("issue_internal_document"):
            if order.status != "closed":
                raise serializers.ValidationError(
                    "Cerrá la comanda antes de emitir un comprobante interno."
                )
            if not order.internaldocument_set.filter(status="issued").exists():
                issue_internal_document_for_order(
                    clinic, order, data.get("recipient") or order_recipient_default(order), request.user
                )

        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data)

    @action(detail=True, methods=["post"], url_path="void")
    @transaction.atomic
    def void_order(self, request, pk=None):
        require_admin(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = self.get_object()
        if order.status == "void":
            raise serializers.ValidationError("La comanda ya está anulada.")
        serializer = ReasonInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if order.allocation_set.filter(reversed_at__isnull=True).exists():
            raise serializers.ValidationError(
                "Revertí primero los cobros aplicados a esta comanda antes de anularla."
            )
        if (
            order.internaldocument_set.filter(status="issued").exists()
            or order.salesinvoice_set.filter(status="issued").exists()
        ):
            raise serializers.ValidationError(
                "Anulá primero los comprobantes vigentes de esta comanda."
            )
        order.status = "void"
        order.save(update_fields=["status", "updated_at"])
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.order.void",
            entity="ServiceOrder",
            entity_id=order.pk,
            reason=serializer.validated_data["reason"],
        )
        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data)

    @action(detail=True, methods=["post"], url_path="internal-document")
    @transaction.atomic
    def internal_document(self, request, pk=None):
        require_cashier(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = self.get_object()
        serializer = InternalDocumentInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        issue_internal_document_for_order(
            clinic, order, serializer.validated_data["recipient"], request.user
        )
        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data, status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=["post"],
        url_path=rf"internal-document/(?P<doc_id>{UUID_REGEX})/void",
    )
    @transaction.atomic
    def void_internal_document(self, request, pk=None, doc_id=None):
        require_admin(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = self.get_object()
        try:
            doc = order.internaldocument_set.get(pk=doc_id)
        except InternalDocument.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        if doc.status == "void":
            raise serializers.ValidationError("El comprobante interno ya está anulado.")
        serializer = ReasonInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        doc.status = "void"
        doc.void_reason = serializer.validated_data["reason"]
        doc.save(update_fields=["status", "void_reason", "updated_at"])
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.internal_document.void",
            entity="InternalDocument",
            entity_id=doc.pk,
            reason=doc.void_reason,
        )
        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data)

    @action(detail=True, methods=["post"], url_path="sales-invoice")
    @transaction.atomic
    def sales_invoice(self, request, pk=None):
        require_cashier(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = self.get_object()
        if order.status != "closed":
            raise serializers.ValidationError("Cerrá la comanda antes de registrar la factura.")
        if order.salesinvoice_set.filter(status="issued").exists():
            raise serializers.ValidationError("La comanda ya tiene una factura fiscal registrada.")
        serializer = SalesInvoiceInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            with transaction.atomic():
                invoice = SalesInvoice.objects.create(
                    clinic=clinic,
                    order=order,
                    issuer_tax_id=data["issuer_tax_id"],
                    kind=data["kind"],
                    point_of_sale=data["point_of_sale"],
                    number=data["number"],
                    issued_on=data.get("issued_on") or clinic_today(clinic),
                    recipient=(data.get("recipient") or "").strip() or order_recipient_default(order),
                    total=round_money(data["total"])
                    if data.get("total") is not None
                    else order_total(order),
                    status="issued",
                    external_ref=(data.get("external_ref") or "").strip(),
                )
        except IntegrityError:
            raise serializers.ValidationError(
                "Ya existe una factura registrada con ese CUIT, tipo, punto de venta y número."
            )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.sales_invoice.register",
            entity="SalesInvoice",
            entity_id=invoice.pk,
        )
        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data, status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=["post"],
        url_path=rf"sales-invoice/(?P<inv_id>{UUID_REGEX})/void",
    )
    @transaction.atomic
    def void_sales_invoice(self, request, pk=None, inv_id=None):
        require_admin(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        order = self.get_object()
        try:
            invoice = order.salesinvoice_set.get(pk=inv_id)
        except SalesInvoice.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        if invoice.status == "void":
            raise serializers.ValidationError("La factura ya está anulada.")
        serializer = ReasonInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invoice.status = "void"
        invoice.save(update_fields=["status", "updated_at"])
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.sales_invoice.void",
            entity="SalesInvoice",
            entity_id=invoice.pk,
            reason=serializer.validated_data["reason"],
        )
        order = self.base_queryset().get(pk=order.pk)
        return Response(ServiceOrderSerializer(order).data)


class PaymentViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = PaymentSerializer
    lookup_value_regex = UUID_REGEX

    def check_permissions(self, request):
        super().check_permissions(request)
        if not request.user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")

    def base_queryset(self):
        return (
            Payment.objects.for_user(self.request.user)
            .select_related(
                "owner",
                "received_by",
                "estimate__surgery__surgery_type",
                "estimate__surgery__appointment__pet",
            )
            .prefetch_related("allocation_set__payment", "refund_set__authorized_by")
        )

    def get_queryset(self):
        qs = self.base_queryset()
        owner_id = (self.request.query_params.get("owner_id") or "").strip()
        if owner_id:
            qs = qs.filter(owner_id=parse_uuid_param(owner_id, "Cliente inválido."))
        kind = (self.request.query_params.get("kind") or "").strip()
        if kind in ("payment", "deposit"):
            qs = qs.filter(kind=kind)
        return qs.order_by("-paid_at", "id")

    def list(self, request, *args, **kwargs):
        rows = list(self.get_queryset())
        if request.query_params.get("available_only") in ("1", "true"):
            rows = [p for p in rows if payment_available(p) > Decimal("0.00")]
        return Response(PaymentSerializer(rows, many=True).data)

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        require_cashier(request.user)
        serializer = PaymentCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        owner = None
        if data.get("owner_id"):
            try:
                owner = Owner.objects.for_user(request.user).get(pk=data["owner_id"], active=True)
            except Owner.DoesNotExist:
                raise serializers.ValidationError("El cliente seleccionado no está disponible.")

        payment = Payment.objects.create(
            cash_session=payment_session(clinic, request.data),
            clinic=clinic,
            owner=owner,
            estimate=None,
            kind="payment",
            paid_at=timezone.now(),
            method=data["method"],
            currency="ARS",
            amount=round_money(data["amount"]),
            reference=data.get("reference", "").strip(),
            received_by=request.user,
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.payment.create",
            entity="Payment",
            entity_id=payment.pk,
        )

        if data.get("order_id"):
            try:
                order = (
                    ServiceOrder.objects.select_for_update()
                    .filter(clinic=clinic)
                    .get(pk=data["order_id"])
                )
            except ServiceOrder.DoesNotExist:
                raise serializers.ValidationError("La comanda seleccionada no está disponible.")
            allocate_payment_to_order(
                clinic, payment, order, min(payment.amount, order_balance(order)), request.user
            )

        payment = self.base_queryset().get(pk=payment.pk)
        return Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="allocate")
    @transaction.atomic
    def allocate(self, request, pk=None):
        require_cashier(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        payment = Payment.objects.select_for_update().get(pk=self.get_object().pk)
        serializer = AllocateInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            order = (
                ServiceOrder.objects.select_for_update()
                .filter(clinic=clinic)
                .get(pk=data["order_id"])
            )
        except ServiceOrder.DoesNotExist:
            raise serializers.ValidationError("La comanda seleccionada no está disponible.")
        allocate_payment_to_order(clinic, payment, order, data.get("amount"), request.user)
        payment = self.base_queryset().get(pk=payment.pk)
        return Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=["post"],
        url_path=rf"allocations/(?P<alloc_id>{UUID_REGEX})/reverse",
    )
    @transaction.atomic
    def reverse_allocation(self, request, pk=None, alloc_id=None):
        require_cashier(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        payment = Payment.objects.select_for_update().get(pk=self.get_object().pk)
        try:
            alloc = payment.allocation_set.select_for_update().get(pk=alloc_id)
        except Allocation.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)
        if alloc.reversed_at is not None:
            raise serializers.ValidationError("Esta imputación ya fue revertida.")
        serializer = ReasonInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        alloc.reversed_at = timezone.now()
        alloc.reversal_reason = serializer.validated_data["reason"]
        alloc.save(update_fields=["reversed_at", "reversal_reason", "updated_at"])
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.allocation.reverse",
            entity="Allocation",
            entity_id=alloc.pk,
            reason=alloc.reversal_reason,
        )
        payment = self.base_queryset().get(pk=payment.pk)
        return Response(PaymentSerializer(payment).data)

    @action(detail=True, methods=["post"], url_path="refund")
    @transaction.atomic
    def refund(self, request, pk=None):
        require_admin(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        payment = Payment.objects.select_for_update().get(pk=self.get_object().pk)
        serializer = RefundInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        available = payment_available(payment)
        amount = round_money(data["amount"])
        if amount > available:
            raise serializers.ValidationError(
                f"No hay saldo disponible suficiente para devolver (disponible: ${available:,.2f})."
            )
        refund = Refund.objects.create(
            cash_session=payment_session(clinic, request.data),
            clinic=clinic,
            payment=payment,
            amount=amount,
            refunded_at=timezone.now(),
            reason=data["reason"],
            authorized_by=request.user,
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.refund.create",
            entity="Refund",
            entity_id=refund.pk,
            reason=data["reason"],
        )
        payment = self.base_queryset().get(pk=payment.pk)
        return Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)


class CashSessionViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = CashSessionSerializer
    lookup_value_regex = UUID_REGEX

    def check_permissions(self, request):
        super().check_permissions(request)
        if not request.user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")
        require_cashier(request.user)

    def base_queryset(self):
        return (
            CashSession.objects.for_user(self.request.user)
            .select_related("clinic", "branch", "register", "opened_by", "closed_by")
            .prefetch_related("cashmovement_set__recorded_by")
        )

    def get_queryset(self):
        return self.base_queryset().order_by("-opened_at", "id")

    @action(detail=False, methods=["get"], url_path="current")
    def current(self, request):
        if "cash_session_id" in request.query_params:
            pk = serializers.UUIDField().run_validation(request.query_params["cash_session_id"])
            session = self.base_queryset().filter(status="open", pk=pk).first()
            if not session:
                raise serializers.ValidationError("La caja elegida ya no está abierta. Actualizá las cajas.")
        else:
            daily_sessions = list(
                self.base_queryset().filter(status="open", register__kind=CashRegister.Kind.DAILY)[:2]
            )
            if len(daily_sessions) > 1:
                raise serializers.ValidationError("Indicá cash_session_id para elegir una caja.")
            if daily_sessions:
                session = daily_sessions[0]
            else:
                other_sessions = list(self.base_queryset().filter(status="open")[:2])
                if len(other_sessions) > 1:
                    raise serializers.ValidationError("Indicá cash_session_id para elegir una caja.")
                session = other_sessions[0] if other_sessions else None
        if session is None:
            return Response({"session": None})
        return Response({"session": CashSessionSerializer(session).data})

    @action(detail=False, methods=["get", "post"], url_path="registers")
    def registers(self, request):
        branch = active_branch(request.user)
        if request.method == "GET" and request.query_params.get("revision") == "1":
            # One query, no history serialization. Counts also detect deleted order lines.
            tables = (
                CashRegister,
                CashSession,
                CashMovement,
                ServiceOrder,
                OrderLine,
                Payment,
                Allocation,
                Refund,
                InternalDocument,
                SalesInvoice,
                Encounter,
                Estimate,
                EstimateLine,
            )
            parts = [
                model.objects.for_user(request.user).order_by().values("clinic_id")
                .annotate(source=Value(model.__name__), latest=Max("updated_at"), total=Count("pk"))
                .values_list("source", "latest", "total")
                for model in tables
            ]
            versions = sorted(parts[0].union(*parts[1:], all=True))
            response = Response({"day": clinic_today(request.user.clinic), "versions": versions})
            response["Cache-Control"] = "private, no-store"
            return response
        rows = CashRegister.objects.for_user(request.user).filter(branch=branch)
        kind_field = serializers.ChoiceField(choices=CashRegister.Kind.choices)
        if request.method == "POST":
            with transaction.atomic():
                clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
                if "id" in request.data:
                    require_admin(request.user)
                    pk = serializers.UUIDField().run_validation(request.data["id"])
                    register = rows.filter(pk=pk).first()
                    if not register:
                        raise serializers.ValidationError("Caja no encontrada.")
                    updated_fields = []
                    operations = []
                    if "name" in request.data:
                        raw_name = serializers.CharField(max_length=60).run_validation(
                            request.data.get("name")
                        )
                        name = " ".join(raw_name.split())
                        if not name:
                            raise serializers.ValidationError("Ingresá un nombre para la caja.")
                        if rows.exclude(pk=register.pk).filter(name__iexact=name).exists():
                            raise serializers.ValidationError(
                                "Ya existe otra caja con ese nombre. Revisá también las archivadas."
                            )
                        if register.name != name:
                            register.name = name
                            updated_fields.append("name")
                            register.cashsession_set.filter(status="open").update(name=name)
                            operations.append("rename")
                    if "kind" in request.data:
                        next_kind = kind_field.run_validation(request.data.get("kind"))
                        if register.kind != next_kind:
                            register.kind = next_kind
                            updated_fields.append("kind")
                            operations.append("change_kind")
                    if "active" in request.data:
                        next_active = serializers.BooleanField().run_validation(
                            request.data.get("active")
                        )
                        if not next_active and register.cashsession_set.filter(status="open").exists():
                            raise serializers.ValidationError(
                                "Cerrá la jornada antes de archivar la caja."
                            )
                        if register.active != next_active:
                            register.active = next_active
                            updated_fields.append("active")
                            operations.append("restore" if register.active else "archive")
                    if updated_fields:
                        register.save(update_fields=[*updated_fields, "updated_at"])
                    operation = operations[0] if len(operations) == 1 else "update"
                else:
                    raw_name = serializers.CharField(max_length=60).run_validation(
                        request.data.get("name")
                    )
                    name = " ".join(raw_name.split())
                    if not name:
                        raise serializers.ValidationError("Ingresá un nombre para la caja.")
                    if rows.filter(name__iexact=name).exists():
                        raise serializers.ValidationError(
                            "La caja ya existe. Revisá también las archivadas."
                        )
                    kind = (
                        kind_field.run_validation(request.data.get("kind"))
                        if "kind" in request.data and request.data.get("kind") is not None
                        else CashRegister.Kind.DAILY
                    )
                    register = CashRegister.objects.create(
                        clinic=clinic, branch=branch, name=name, kind=kind
                    )
                    operation = "create"
                AuditEvent.objects.create(
                    clinic=clinic,
                    actor=request.user,
                    entity="CashRegister",
                    entity_id=register.pk,
                    action=f"billing.register.{operation}",
                )
        return Response(list(rows.order_by("kind", "name").values("id", "name", "kind", "active")))

    @action(detail=False, methods=["post"], url_path="open")
    @transaction.atomic
    def open_session(self, request):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        branch = active_branch(request.user)
        serializer = CashSessionOpenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        registers = CashRegister.objects.filter(clinic=clinic, branch=branch)
        if "register_id" in data:
            register = registers.filter(pk=data["register_id"]).first()
        else:
            # Previous clients open by name.
            name = " ".join(data["name"].split())
            register = registers.filter(name__iexact=name).first()
            if not register:
                register = CashRegister.objects.create(clinic=clinic, branch=branch, name=name)
        if not register or not register.active:
            raise serializers.ValidationError("Elegí una caja habilitada de esta sede.")
        if register.cashsession_set.filter(status="open").exists():
            raise serializers.ValidationError("Esta caja ya tiene una jornada abierta.")
        if data.get("business_date") and data["business_date"] != clinic_today(clinic):
            raise serializers.ValidationError("La apertura debe corresponder al día de hoy.")
        session = CashSession.objects.create(
            register=register, name=register.name,
            clinic=clinic,
            branch=branch,
            business_date=data.get("business_date") or clinic_today(clinic),
            status="open",
            opened_at=timezone.now(),
            opened_by=request.user,
            # An internal transfer already credits the destination via its incoming movement.
            opening_amount=0 if "source_session_id" in data else round_money(data["opening_amount"]),
            opening_notes=data.get("opening_notes", "").strip(),
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.cash_session.open",
            entity="CashSession",
            entity_id=session.pk,
        )
        if "source_session_id" in data:
            transfer_cash(clinic, request.user, branch, {
                "transfer_id": session.pk,
                "destination": session.pk,
                "sources": [{"session_id": data["source_session_id"], "amount": data["opening_amount"]}],
                "reason": "Fondo de apertura",
            })
        session = self.base_queryset().get(pk=session.pk)
        return Response(CashSessionSerializer(session).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"], url_path="transfer")
    @transaction.atomic
    def transfer(self, request):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        return Response(transfer_cash(clinic, request.user, active_branch(request.user), request.data),
                        status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="pool")
    @transaction.atomic
    def pool(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        session = (
            CashSession.objects.select_for_update(of=("self",))
            .select_related("register")
            .get(pk=self.get_object().pk)
        )
        if session.status != "open" or session_requires_close(session, clinic_today(clinic)):
            raise serializers.ValidationError(
                "El retiro requiere una caja abierta y vigente (cerrá primero las diarias de días anteriores)."
            )
        money = serializers.DecimalField(max_digits=16, decimal_places=2, min_value=Decimal("0"))
        reserve = money.run_validation(request.data.get("change_left"))
        reviewed = money.run_validation(request.data.get("reviewed_cash"))
        cash = Decimal(compute_cash_session_summary(session)["expected_cash"])
        if cash != reviewed:
            raise serializers.ValidationError("El saldo cambió. Actualizá la caja antes de retirar.")
        counted = money.run_validation(request.data.get("counted_cash", reviewed))
        if reserve >= counted:
            raise serializers.ValidationError("El fondo debe ser menor al efectivo disponible.")
        # Older clients submit only the reserve and reviewed balance.
        reason = serializers.CharField(max_length=80).run_validation(
            request.data.get("reason", "Retiro de efectivo")
        )
        detail = f"Retiro · {reason} · Fondo $ {reserve:.2f}"
        if "counted_cash" in request.data:
            detail += f" · Contado $ {counted:.2f} · Diferencia $ {counted - cash:.2f}"
        movement = CashMovement.objects.create(
            clinic=clinic, session=session, recorded_by=request.user, occurred_at=timezone.now(),
            kind="out", amount=counted - reserve, change_left=reserve,
            description=detail,
        )
        AuditEvent.objects.create(clinic=clinic, actor=request.user, action="billing.cash_session.pool",
                                  entity="CashMovement", entity_id=movement.pk, reason=reason)
        return Response({"total": str(movement.amount)}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="movements")
    @transaction.atomic
    def add_movement(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        session = (
            CashSession.objects.select_for_update(of=("self",))
            .select_related("register")
            .get(pk=self.get_object().pk)
        )
        if session.status != "open":
            raise serializers.ValidationError(
                "No se pueden cargar movimientos en una caja ya cerrada."
            )
        if session_requires_close(session, clinic_today(clinic)):
            raise serializers.ValidationError(
                "Esta caja diaria pertenece a un día anterior. Cerrala y abrí la caja de hoy para cargar movimientos."
            )
        serializer = CashMovementInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        movement = CashMovement.objects.create(
            clinic=clinic,
            session=session,
            kind=data["kind"],
            method=data["method"],
            category=data["category"],
            reference=data["reference"],
            amount=round_money(data["amount"]),
            description=data["description"],
            occurred_at=timezone.now(),
            recorded_by=request.user,
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.cash_movement.create",
            entity="CashMovement",
            entity_id=movement.pk,
            reason=data["description"],
        )
        session = self.base_queryset().get(pk=session.pk)
        return Response(CashSessionSerializer(session).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="close")
    @transaction.atomic
    def close_session(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        session = CashSession.objects.select_for_update().get(pk=self.get_object().pk)
        if session.status != "open":
            raise serializers.ValidationError("Esta caja ya fue cerrada.")
        serializer = CashSessionCloseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        closed_at = timezone.now()
        summary = compute_cash_session_summary(session, until=closed_at)
        expected_cash = Decimal(summary["expected_cash"])
        expected_non_cash = Decimal(summary["expected_non_cash"])
        expected_total = Decimal(summary["expected_total"])
        counted_cash = round_money(data["counted_cash"])
        if "reviewed_cash" in data and data["reviewed_cash"] != expected_cash:
            raise serializers.ValidationError("Cambió el efectivo calculado. Actualizá la caja y repetí el arqueo.")
        difference = round_money(counted_cash - expected_cash)

        session.status = "closed"
        session.closed_at = closed_at
        session.closed_by = request.user
        session.counted_cash = counted_cash
        session.expected_cash = expected_cash
        session.expected_non_cash = expected_non_cash
        session.expected_total = expected_total
        session.difference = difference
        session.closing_notes = data.get("closing_notes", "").strip()
        session.summary_snapshot = summary
        session.save(
            update_fields=[
                "status",
                "closed_at",
                "closed_by",
                "counted_cash",
                "expected_cash",
                "expected_non_cash",
                "expected_total",
                "difference",
                "closing_notes",
                "summary_snapshot",
                "updated_at",
            ]
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="billing.cash_session.close",
            entity="CashSession",
            entity_id=session.pk,
            reason=session.closing_notes,
        )
        session = self.base_queryset().get(pk=session.pk)
        return Response(CashSessionSerializer(session).data)
