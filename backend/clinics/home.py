from datetime import timedelta
from zoneinfo import ZoneInfo

from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from appointments.models import Appointment
from billing.models import CashSession, Payment, Refund, ServiceOrder
from clinical.models import Encounter
from .views import active_branch


def patient_row(row, instant, zone):
    return {
        "id": row.pk,
        "patient_id": row.pet_id,
        "patient": row.pet.name,
        "owner": row.owner.full_name,
        "professional": row.veterinarian.user.full_name,
        "room": row.room.name,
        "time": instant.astimezone(zone).strftime("%H:%M"),
        "status": row.status,
    }


class HomeView(APIView):
    def get(self, request):
        user = request.user
        branch = active_branch(user)
        zone = ZoneInfo(user.clinic.timezone)
        now = timezone.localtime(timezone=zone)
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        end = start + timedelta(days=1)
        appointments = Appointment.objects.for_user(user).filter(
            room__branch=branch, starts_at__gte=start, starts_at__lt=end,
        ).exclude(status="cancelled")
        encounters = Encounter.objects.for_user(user).filter(
            room__branch=branch, kind="consultation", status="open",
            opened_at__gte=start, opened_at__lt=end,
        )
        if user.role == User.Role.VETERINARIAN:
            appointments = appointments.filter(veterinarian__user=user, veterinarian__active=True)
            encounters = encounters.filter(veterinarian__user=user, veterinarian__active=True)
        elif user.role not in (User.Role.ADMIN, User.Role.RECEPTIONIST):
            raise PermissionDenied()

        related = ("pet", "owner", "room", "veterinarian__user")
        pending = appointments.filter(status__in=["confirmed", "pending", "waiting"],
                                      encounter__isnull=True).exclude(room__kind="surgery")
        waiting = pending.filter(status="waiting").order_by("waiting_since", "starts_at", "id")
        upcoming = pending.exclude(status="waiting").filter(starts_at__gte=now).order_by("starts_at", "id")
        operations = appointments.filter(room__kind="surgery").exclude(
            surgery__status__in=["completed", "cancelled"]
        ).exclude(status="attended", surgery__isnull=True).order_by("starts_at", "id")

        def rows(query, limit):
            return [patient_row(a, a.waiting_since or a.starts_at, zone)
                    for a in query.select_related(*related)[:limit]]

        result = {
            "date": start.date(), "time": now.strftime("%H:%M"),
            "appointments": appointments.count(),
            "waiting_count": waiting.count(), "waiting": rows(waiting, 5),
            "upcoming": rows(upcoming, 6),
            "ongoing_count": encounters.count(),
            "ongoing": [patient_row(e, e.opened_at, zone)
                        for e in encounters.select_related(*related).order_by("opened_at")[:5]],
            "surgery_count": operations.count(),
            "surgeries": [
                {**patient_row(a, a.starts_at, zone),
                 "procedure": a.surgery.surgery_type.name if hasattr(a, "surgery") else "Cirugía",
                 "in_progress": getattr(getattr(a, "surgery", None), "status", None) == "in_progress"}
                for a in operations.select_related(*related, "surgery__surgery_type")[:5]
            ],
        }
        if user.role != User.Role.VETERINARIAN:
            orders = ServiceOrder.objects.for_user(user)
            result["orders"] = orders.filter(status="open").count()
        if user.role == User.Role.ADMIN:
            payments = Payment.objects.for_user(user).filter(paid_at__gte=start, paid_at__lt=end)
            refunds = Refund.objects.for_user(user).filter(refunded_at__gte=start, refunded_at__lt=end)
            net = payments.aggregate(total=Sum("amount", default=0))["total"]
            net -= refunds.aggregate(total=Sum("amount", default=0))["total"]
            result["net"] = f"{net:.2f}"
            result["sales"] = orders.filter(status="closed", closed_at__gte=start, closed_at__lt=end).count()
            result["registers"] = [
                {"name": s.name, "kind": s.register.kind,
                 "overdue": s.register.kind == "daily" and s.business_date < start.date()}
                for s in CashSession.objects.for_user(user).filter(
                    branch=branch, status="open"
                ).select_related("register").order_by("name")
            ]
        response = Response(result)
        response["Cache-Control"] = "private, no-store"
        return response
