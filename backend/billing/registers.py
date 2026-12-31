from decimal import Decimal
from zoneinfo import ZoneInfo

from django.utils import timezone
from rest_framework import serializers

from accounts.models import AuditEvent
from .models import CashMovement, CashSession
from .serializers import compute_cash_session_summary


def payment_session(clinic, data):
    """Called within the clinic lock shared with opening, transfers and closing."""
    sessions = CashSession.objects.filter(clinic=clinic, status="open")
    if "cash_session_id" in data and data["cash_session_id"] is not None:
        pk = serializers.UUIDField().run_validation(data["cash_session_id"])
        session = sessions.filter(pk=pk).first()
        if not session:
            raise serializers.ValidationError("La caja elegida ya no está abierta. Actualizá las cajas.")
    else:
        choices = list(sessions[:2])
        if len(choices) > 1:
            raise serializers.ValidationError("Hay varias cajas abiertas. Elegí una para registrar la operación.")
        if not choices:
            return None
        session = choices[0]
    if session.business_date != timezone.localdate(timezone=ZoneInfo(clinic.timezone)):
        raise serializers.ValidationError("Elegí una caja de hoy para registrar el movimiento.")
    return session


class Contribution(serializers.Serializer):
    session_id = serializers.UUIDField()
    amount = serializers.DecimalField(max_digits=16, decimal_places=2, min_value=Decimal("0.01"))


class TransferInput(serializers.Serializer):
    transfer_id = serializers.UUIDField()
    destination = serializers.UUIDField()
    sources = Contribution(many=True, allow_empty=False, max_length=50)
    reason = serializers.CharField(max_length=80, allow_blank=True, default="")


def transfer_cash(clinic, actor, branch, payload):
    form = TransferInput(data=payload)
    form.is_valid(raise_exception=True)
    data = form.validated_data
    group = data["transfer_id"]
    if CashMovement.objects.filter(clinic=clinic, transfer_id=group).exists():
        raise serializers.ValidationError("Esta transferencia ya fue registrada. Actualizá las cajas.")
    amounts = {row["session_id"]: row["amount"] for row in data["sources"]}
    destination = data["destination"]
    if destination in amounts or len(amounts) != len(data["sources"]):
        raise serializers.ValidationError("Las cajas de origen y destino deben ser distintas.")
    stamp = timezone.now()
    sessions = CashSession.objects.select_for_update().filter(
        clinic=clinic, branch=branch, status="open", business_date=stamp.astimezone(ZoneInfo(clinic.timezone)).date()
    ).in_bulk([*amounts, destination])
    if len(sessions) != len(amounts) + 1:
        raise serializers.ValidationError("Usá cajas abiertas de hoy en la misma sede.")
    target = sessions[destination]
    label = "Transferencia"
    note = " · " + data["reason"] if data["reason"] else ""
    movements = []
    for pk, amount in amounts.items():
        source = sessions[pk]
        if amount > Decimal(compute_cash_session_summary(source)["expected_cash"]):
            raise serializers.ValidationError(f"El efectivo de {source.name} es insuficiente.")
        for session, kind, detail in (
            (source, "out", f"hacia {target.name}"), (target, "in", f"desde {source.name}")
        ):
            movements.append(CashMovement(
                clinic=clinic, session=session, recorded_by=actor, occurred_at=stamp,
                transfer_id=group, kind=kind, amount=amount, description=f"{label} {detail}{note}",
            ))
    CashMovement.objects.bulk_create(movements)
    AuditEvent.objects.create(clinic=clinic, actor=actor, action="billing.cash_session.transfer",
                              entity="CashTransfer", entity_id=group, reason=data["reason"])
    return {"transfer_id": group, "total": str(sum(amounts.values()))}
