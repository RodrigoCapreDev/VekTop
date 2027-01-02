from datetime import date, datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AuditEvent, User, Veterinarian
from clinics.models import Clinic
from clinics.views import active_branch
from .models import Appointment, Room, Shift
from .reminders import sync_appointment_email_reminder
from .serializers import (
    ALLOWED_APPOINTMENT_TRANSITIONS,
    AppointmentCreateSerializer,
    AppointmentSerializer,
    AppointmentUpdateSerializer,
    RoomSerializer,
    ShiftSerializer,
    WeeklyScheduleInputSerializer,
    resolve_booking_slot,
)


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


def parse_uuid_param(raw, message="Identificador inválido."):
    try:
        return UUID(raw)
    except ValueError:
        raise serializers.ValidationError(message)


def parse_date_param(raw, message="Fecha inválida."):
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise serializers.ValidationError(message)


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
                Veterinarian.schedulable("veterinarian__"),
                room__branch=branch,
                room__active=True,
                veterinarian__active=True,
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
                parse_uuid_param(raw)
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


class AppointmentViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = AppointmentSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        self._branch = active_branch(request.user)
        if request.method == "POST" and request.user.role == User.Role.VETERINARIAN:
            if not request.data.get("is_overbooking"):
                raise PermissionDenied("Solo recepción o administración pueden agendar turnos.")

    def base_queryset(self):
        return (
            Appointment.objects.for_user(self.request.user)
            .filter(room__branch=self._branch)
            .select_related(
                "clinic",
                "pet__species",
                "owner",
                "veterinarian__user",
                "room",
                "surgery",
                "encounter",
            )
            .order_by("starts_at", "id")
        )

    def get_queryset(self):
        qs = self.base_queryset()
        if self.action != "list":
            return qs

        clinic = self._branch.clinic
        params = self.request.query_params
        exact_date = params.get("date")
        if exact_date:
            target = parse_date_param(exact_date)
            qs = qs.filter(
                starts_at__gte=clinic_day_start(clinic, target),
                starts_at__lt=clinic_day_start(clinic, target + timedelta(days=1)),
            )
        else:
            date_from = params.get("date_from")
            if date_from:
                qs = qs.filter(starts_at__gte=clinic_day_start(clinic, parse_date_param(date_from)))
            date_to = params.get("date_to")
            if date_to:
                end_day = parse_date_param(date_to) + timedelta(days=1)
                qs = qs.filter(starts_at__lt=clinic_day_start(clinic, end_day))

        for param, field in (
            ("veterinarian_id", "veterinarian_id"),
            ("room_id", "room_id"),
            ("pet_id", "pet_id"),
        ):
            raw = params.get(param)
            if raw:
                parse_uuid_param(raw)
                qs = qs.filter(**{field: raw})

        room_kind = params.get("room_kind")
        if room_kind:
            if room_kind not in ("consultation", "surgery", "diagnostic"):
                raise serializers.ValidationError("Tipo de sala inválido.")
            qs = qs.filter(room__kind=room_kind)

        appt_status = params.get("status")
        if appt_status:
            if appt_status not in ALLOWED_APPOINTMENT_TRANSITIONS:
                raise serializers.ValidationError("Estado de turno inválido.")
            qs = qs.filter(status=appt_status)
            if appt_status == "waiting":
                qs = qs.order_by("waiting_since", "starts_at", "id")

        return qs

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        serializer = AppointmentCreateSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            vet = Veterinarian.objects.for_user(request.user).select_related("user").get(
                Veterinarian.schedulable(), pk=data["veterinarian_id"], active=True
            )
        except Veterinarian.DoesNotExist:
            raise serializers.ValidationError("El profesional seleccionado no está disponible.")

        if request.user.role == User.Role.VETERINARIAN:
            if not data["is_overbooking"]:
                raise PermissionDenied("Solo recepción o administración pueden agendar turnos.")
            if vet.user_id != request.user.id:
                raise PermissionDenied("Solo podés registrar sobreturnos para vos mismo.")

        room = None
        if data.get("room_id"):
            try:
                room = Room.objects.for_user(request.user).get(
                    pk=data["room_id"], branch=self._branch, active=True
                )
            except Room.DoesNotExist:
                raise serializers.ValidationError("El consultorio seleccionado no está disponible.")

        pet = serializer.resolve_pet(clinic, request.user, data)
        room, starts_at, ends_at = resolve_booking_slot(
            clinic=clinic,
            branch=self._branch,
            veterinarian=vet,
            day=data["day"],
            start_local=data["start_local"],
            end_local=data["end_local"],
            pet=pet,
            room=room,
            is_overbooking=data["is_overbooking"],
        )

        waiting_since = timezone.now() if data["status"] == "waiting" else None
        try:
            appt = Appointment.objects.create(
                clinic=clinic,
                pet=pet,
                owner=pet.owner,
                veterinarian=vet,
                room=room,
                starts_at=starts_at,
                ends_at=ends_at,
                status=data["status"],
                is_overbooking=data["is_overbooking"],
                waiting_since=waiting_since,
                reason=data["reason"],
                internal_notes=data["internal_notes"].strip(),
                created_by=request.user,
            )
        except IntegrityError:
            raise serializers.ValidationError(
                "El profesional, el paciente o el consultorio ya tienen un turno en ese horario."
            )

        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="appointments.overbooking" if data["is_overbooking"] else "appointments.create",
            entity="Appointment",
            entity_id=appt.pk,
        )
        sync_appointment_email_reminder(appt)
        appt = self.base_queryset().get(pk=appt.pk)
        return Response(AppointmentSerializer(appt).data, status=status.HTTP_201_CREATED)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        appt = self.get_object()

        serializer = AppointmentUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        reschedule_fields = {"day", "start_local", "end_local", "veterinarian_id", "room_id"}
        is_reschedule = bool(reschedule_fields & set(data.keys()))

        if request.user.role == User.Role.VETERINARIAN:
            if appt.veterinarian.user_id != request.user.id:
                raise PermissionDenied("Solo podés editar tus propios turnos.")
            if is_reschedule or "reason" in data:
                raise PermissionDenied("Solo recepción o administración pueden reprogramar turnos.")

        try:
            linked_surgery = appt.surgery
        except Appointment.surgery.RelatedObjectDoesNotExist:
            linked_surgery = None

        if "status" in data:
            next_status = data["status"]
            if next_status not in ALLOWED_APPOINTMENT_TRANSITIONS[appt.status]:
                raise serializers.ValidationError(
                    "No se permite pasar el turno a ese estado desde su estado actual."
                )
            if next_status == "cancelled" and linked_surgery and linked_surgery.status == "in_progress":
                raise serializers.ValidationError(
                    "No se puede cancelar un turno con cirugía en curso."
                )
            if next_status == "waiting" and appt.waiting_since is None:
                appt.waiting_since = timezone.now()
            appt.status = next_status

        if "internal_notes" in data:
            appt.internal_notes = data["internal_notes"].strip()
        if "reason" in data:
            appt.reason = data["reason"]

        if is_reschedule:
            if appt.status in ("attended", "cancelled"):
                raise serializers.ValidationError(
                    "No se puede reprogramar un turno atendido o cancelado."
                )
            tz = clinic_zone(clinic)
            cur_start = appt.starts_at.astimezone(tz)
            cur_end = appt.ends_at.astimezone(tz)
            day = data.get("day", cur_start.date())
            start_local = data.get("start_local", cur_start.time().replace(second=0, microsecond=0))
            end_local = data.get("end_local", cur_end.time().replace(second=0, microsecond=0))

            if "veterinarian_id" in data:
                try:
                    vet = Veterinarian.objects.for_user(request.user).select_related("user").get(
                        Veterinarian.schedulable(), pk=data["veterinarian_id"], active=True
                    )
                except Veterinarian.DoesNotExist:
                    raise serializers.ValidationError(
                        "El profesional seleccionado no está disponible."
                    )
            else:
                vet = appt.veterinarian

            room = None
            if "room_id" in data and data["room_id"] is not None:
                try:
                    room = Room.objects.for_user(request.user).get(
                        pk=data["room_id"], branch=self._branch, active=True
                    )
                except Room.DoesNotExist:
                    raise serializers.ValidationError(
                        "El consultorio seleccionado no está disponible."
                    )

            room, starts_at, ends_at = resolve_booking_slot(
                clinic=clinic,
                branch=self._branch,
                veterinarian=vet,
                day=day,
                start_local=start_local,
                end_local=end_local,
                pet=appt.pet,
                room=room,
                required_room_kind="surgery" if linked_surgery else None,
                exclude_appointment_id=appt.pk,
                is_overbooking=appt.is_overbooking,
            )
            appt.veterinarian = vet
            appt.room = room
            appt.starts_at = starts_at
            appt.ends_at = ends_at

        try:
            appt.save()
        except IntegrityError:
            raise serializers.ValidationError(
                "El profesional, el paciente o el consultorio ya tienen un turno en ese horario."
            )

        if appt.status == "cancelled" and linked_surgery and linked_surgery.status == "planned":
            linked_surgery.status = "cancelled"
            linked_surgery.save(update_fields=["status", "updated_at"])

        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="appointments.cancel" if appt.status == "cancelled" else "appointments.update",
            entity="Appointment",
            entity_id=appt.pk,
        )
        sync_appointment_email_reminder(appt)
        appt = self.base_queryset().get(pk=appt.pk)
        return Response(AppointmentSerializer(appt).data)
