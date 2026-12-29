from datetime import datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import serializers, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AuditEvent, User
from clinics.models import Clinic
from clinics.views import active_branch
from .models import Appointment, Room, Shift
from .serializers import RoomSerializer, ShiftSerializer, WeeklyScheduleInputSerializer


def clinic_zone(clinic):
    return ZoneInfo(clinic.timezone)


def clinic_today(clinic):
    return timezone.now().astimezone(clinic_zone(clinic)).date()


def clinic_day_start(clinic, day=None):
    tz = clinic_zone(clinic)
    target = day or clinic_today(clinic)
    return datetime.combine(target, time.min, tzinfo=tz)


def require_admin(user):
    if user.role != User.Role.ADMIN:
        raise PermissionDenied("Solo administración puede editar consultorios y horarios.")


class RoomViewSet(viewsets.ModelViewSet):
    serializer_class = RoomSerializer
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        self._branch = active_branch(request.user)
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            require_admin(request.user)

    def get_queryset(self):
        return (
            Room.objects.for_user(self.request.user)
            .filter(branch=self._branch, active=True)
            .order_by("name", "id")
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["branch"] = self._branch
        return context

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer):
        room = serializer.save(clinic=self._branch.clinic, branch=self._branch)
        AuditEvent.objects.create(
            clinic=self._branch.clinic,
            actor=self.request.user,
            action="scheduling.room.create",
            entity="Room",
            entity_id=room.pk,
        )

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        return super().update(request, *args, **kwargs)

    def perform_update(self, serializer):
        room = serializer.save()
        AuditEvent.objects.create(
            clinic=self._branch.clinic,
            actor=self.request.user,
            action="scheduling.room.update",
            entity="Room",
            entity_id=room.pk,
        )

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        room = self.get_object()
        today = clinic_today(clinic)
        if (
            Shift.objects.filter(clinic=clinic, room=room)
            .filter(Q(valid_to__isnull=True) | Q(valid_to__gte=today))
            .exists()
        ):
            raise serializers.ValidationError("El consultorio todavía tiene horarios asignados.")
        if (
            Appointment.objects.filter(
                clinic=clinic,
                room=room,
                starts_at__gte=clinic_day_start(clinic, today),
            )
            .exclude(status__in=["cancelled", "attended"])
            .exists()
        ):
            raise serializers.ValidationError("El consultorio todavía tiene turnos pendientes.")
        room.active = False
        room.save(update_fields=["active", "updated_at"])
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="scheduling.room.archive",
            entity="Room",
            entity_id=room.pk,
        )
        return Response(status=204)


class ShiftScheduleView(APIView):
    def active_shifts(self, user, branch):
        today = clinic_today(branch.clinic)
        return (
            Shift.objects.for_user(user)
            .filter(
                room__branch=branch,
                room__active=True,
                veterinarian__active=True,
                veterinarian__user__is_active=True,
                valid_from__lte=today,
            )
            .filter(Q(valid_to__isnull=True) | Q(valid_to__gte=today))
            .select_related("veterinarian__user", "room")
            .order_by("weekday", "start_local", "room__name", "id")
        )

    def get(self, request):
        branch = active_branch(request.user)
        queryset = self.active_shifts(request.user, branch)

        weekday = request.query_params.get("weekday")
        if weekday is not None and weekday != "":
            try:
                day_num = int(weekday)
            except ValueError:
                raise serializers.ValidationError("Día de semana inválido.")
            if not 1 <= day_num <= 7:
                raise serializers.ValidationError("Día de semana inválido.")
            queryset = queryset.filter(weekday=day_num)

        for param, field in (
            ("veterinarian_id", "veterinarian_id"),
            ("room_id", "room_id"),
        ):
            raw = request.query_params.get(param)
            if raw:
                try:
                    UUID(raw)
                except ValueError:
                    raise serializers.ValidationError("Identificador inválido.")
                queryset = queryset.filter(**{field: raw})

        return Response(ShiftSerializer(queryset, many=True).data)

    @transaction.atomic
    def put(self, request):
        require_admin(request.user)
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        branch = active_branch(request.user)
        serializer = WeeklyScheduleInputSerializer(
            data=request.data, context={"request": request, "branch": branch}
        )
        serializer.is_valid(raise_exception=True)
        rows = serializer.validated_data["shifts"]

        tz = clinic_zone(clinic)
        today = clinic_today(clinic)
        appointments = (
            Appointment.objects.filter(
                clinic=clinic,
                room__branch=branch,
                starts_at__gte=clinic_day_start(clinic, today),
            )
            .exclude(status__in=["cancelled", "attended"])
            .select_related("pet", "room")
            .order_by("starts_at", "id")
        )
        for appt in appointments:
            local_start = appt.starts_at.astimezone(tz)
            local_end = appt.ends_at.astimezone(tz)
            covered = local_start.date() == local_end.date() and any(
                r["weekday"] == local_start.isoweekday()
                and r["veterinarian_id"] == appt.veterinarian_id
                and r["room_id"] == appt.room_id
                and r["start_local"] <= local_start.time()
                and local_end.time() <= r["end_local"]
                for r in rows
            )
            if not covered:
                raise serializers.ValidationError(
                    f"Primero reprogramá el turno de {appt.pet.name} del "
                    f"{local_start:%d/%m/%Y} a las {local_start:%H:%M} en {appt.room.name}."
                )

        def shift_key(weekday, vet_id, room_id, start_local, end_local, slot_minutes):
            return (weekday, vet_id, room_id, start_local, end_local, slot_minutes)

        incoming = {
            shift_key(
                r["weekday"],
                r["veterinarian_id"],
                r["room_id"],
                r["start_local"],
                r["end_local"],
                r["slot_minutes"],
            ): r
            for r in rows
        }
        existing = list(
            Shift.objects.filter(clinic=clinic, room__branch=branch).filter(
                Q(valid_to__isnull=True) | Q(valid_to__gte=today)
            )
        )
        kept = set()
        yesterday = today - timedelta(days=1)
        for current in existing:
            key = shift_key(
                current.weekday,
                current.veterinarian_id,
                current.room_id,
                current.start_local,
                current.end_local,
                current.slot_minutes,
            )
            if key in incoming and current.valid_from <= today and current.valid_to is None:
                kept.add(key)
            elif current.valid_from < today:
                current.valid_to = yesterday
                current.save(update_fields=["valid_to", "updated_at"])
            else:
                current.delete()

        for key, row in incoming.items():
            if key not in kept:
                Shift.objects.create(
                    clinic=clinic,
                    veterinarian=row["veterinarian"],
                    room=row["room"],
                    weekday=row["weekday"],
                    start_local=row["start_local"],
                    end_local=row["end_local"],
                    slot_minutes=row["slot_minutes"],
                    valid_from=today,
                    valid_to=None,
                )

        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="scheduling.shifts.update",
            entity="Branch",
            entity_id=branch.pk,
        )
        return Response(ShiftSerializer(self.active_shifts(request.user, branch), many=True).data)
