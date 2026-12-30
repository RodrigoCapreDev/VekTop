from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from accounts.models import AuditEvent, User, Veterinarian
from appointments.models import Appointment, Room
from appointments.serializers import resolve_booking_slot
from appointments.views import (
    clinic_day_start,
    parse_date_param,
    parse_uuid_param,
    require_admin,
)
from clinics.models import Clinic
from clinics.views import active_branch
from patients.models import Pet
from .models import PreOp, Surgery, SurgeryType
from .serializers import (
    ALLOWED_SURGERY_TRANSITIONS,
    PreOpCreateSerializer,
    PreOpSerializer,
    SurgeryCreateSerializer,
    SurgerySerializer,
    SurgeryTypeSerializer,
    SurgeryUpdateSerializer,
)


class SurgeryTypeViewSet(viewsets.ModelViewSet):
    serializer_class = SurgeryTypeSerializer
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        if not request.user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            require_admin(request.user)

    def get_queryset(self):
        return (
            SurgeryType.objects.for_user(self.request.user)
            .filter(active=True)
            .order_by("name", "id")
        )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["clinic"] = self.request.user.clinic
        return context

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer):
        record = serializer.save(clinic=self.request.user.clinic)
        AuditEvent.objects.create(
            clinic=self.request.user.clinic,
            actor=self.request.user,
            action="surgery.type.create",
            entity="SurgeryType",
            entity_id=record.pk,
        )

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        return super().update(request, *args, **kwargs)

    def perform_update(self, serializer):
        record = serializer.save()
        AuditEvent.objects.create(
            clinic=self.request.user.clinic,
            actor=self.request.user,
            action="surgery.type.update",
            entity="SurgeryType",
            entity_id=record.pk,
        )

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        record = self.get_object()
        if Surgery.objects.filter(
            clinic=clinic, surgery_type=record, status__in=["planned", "in_progress"]
        ).exists():
            raise serializers.ValidationError(
                "Este tipo de cirugía todavía tiene procedimientos activos."
            )
        record.active = False
        record.save(update_fields=["active", "updated_at"])
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="surgery.type.archive",
            entity="SurgeryType",
            entity_id=record.pk,
        )
        return Response(status=204)


class SurgeryViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = SurgerySerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        self._branch = active_branch(request.user)
        if request.method == "POST" and self.action == "create":
            if request.user.role == User.Role.VETERINARIAN:
                raise PermissionDenied("Solo recepción o administración pueden programar cirugías.")

    def base_queryset(self):
        return (
            Surgery.objects.for_user(self.request.user)
            .filter(appointment__room__branch=self._branch)
            .select_related(
                "clinic",
                "surgery_type",
                "confirmed_by",
                "appointment__clinic",
                "appointment__pet__species",
                "appointment__pet__breed",
                "appointment__owner",
                "appointment__veterinarian__user",
                "appointment__room",
            )
            .prefetch_related("preop_set__veterinarian__user")
            .order_by("appointment__starts_at", "id")
        )

    def get_queryset(self):
        qs = self.base_queryset()
        if self.action != "list":
            return qs

        clinic = self._branch.clinic
        params = self.request.query_params
        surgery_status = params.get("status")
        if surgery_status:
            if surgery_status not in ALLOWED_SURGERY_TRANSITIONS:
                raise serializers.ValidationError("Estado de cirugía inválido.")
            qs = qs.filter(status=surgery_status)

        date_from = params.get("date_from")
        if date_from:
            qs = qs.filter(
                appointment__starts_at__gte=clinic_day_start(clinic, parse_date_param(date_from))
            )
        date_to = params.get("date_to")
        if date_to:
            end_day = parse_date_param(date_to) + timedelta(days=1)
            qs = qs.filter(appointment__starts_at__lt=clinic_day_start(clinic, end_day))

        for param, field in (
            ("veterinarian_id", "appointment__veterinarian_id"),
            ("pet_id", "appointment__pet_id"),
        ):
            raw = params.get(param)
            if raw:
                parse_uuid_param(raw)
                qs = qs.filter(**{field: raw})

        return qs

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        serializer = SurgeryCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            pet = Pet.objects.for_user(request.user).select_related("owner", "species").get(
                pk=data["pet_id"], active=True, owner__active=True
            )
        except Pet.DoesNotExist:
            raise serializers.ValidationError("El paciente seleccionado no está disponible.")

        try:
            surgery_type = SurgeryType.objects.for_user(request.user).get(
                pk=data["surgery_type_id"], active=True
            )
        except SurgeryType.DoesNotExist:
            raise serializers.ValidationError("El tipo de cirugía seleccionado no está disponible.")

        try:
            surgeon = Veterinarian.objects.for_user(request.user).select_related("user").get(
                pk=data["veterinarian_id"], active=True, user__is_active=True
            )
        except Veterinarian.DoesNotExist:
            raise serializers.ValidationError("El profesional seleccionado no está disponible.")

        try:
            room = Room.objects.for_user(request.user).get(
                pk=data["room_id"], branch=self._branch, active=True
            )
        except Room.DoesNotExist:
            raise serializers.ValidationError("El quirófano seleccionado no está disponible.")

        room, starts_at, ends_at = resolve_booking_slot(
            clinic=clinic,
            branch=self._branch,
            veterinarian=surgeon,
            day=data["day"],
            start_local=data["start_local"],
            end_local=data["end_local"],
            pet=pet,
            room=room,
            required_room_kind="surgery",
        )

        try:
            appointment = Appointment.objects.create(
                clinic=clinic,
                pet=pet,
                owner=pet.owner,
                veterinarian=surgeon,
                room=room,
                starts_at=starts_at,
                ends_at=ends_at,
                status="pending",
                reason=surgery_type.name,
                internal_notes=data["internal_notes"].strip(),
                created_by=request.user,
            )
            surgery = Surgery.objects.create(
                clinic=clinic,
                appointment=appointment,
                surgery_type=surgery_type,
                status="planned",
                instructions=data["instructions"].strip(),
            )
        except IntegrityError:
            raise serializers.ValidationError(
                "El profesional, el paciente o el quirófano ya tienen un turno en ese horario."
            )

        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="surgery.create",
            entity="Surgery",
            entity_id=surgery.pk,
        )
        surgery = self.base_queryset().get(pk=surgery.pk)
        return Response(SurgerySerializer(surgery).data, status=status.HTTP_201_CREATED)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        surgery = self.get_object()

        serializer = SurgeryUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if request.user.role == User.Role.VETERINARIAN:
            if surgery.appointment.veterinarian.user_id != request.user.id:
                raise PermissionDenied("Solo podés actualizar las cirugías asignadas a tu agenda.")
            if data.get("confirm"):
                raise PermissionDenied("La confirmación operativa corresponde a recepción o administración.")

        if "instructions" in data:
            if surgery.status in ("completed", "cancelled"):
                raise serializers.ValidationError(
                    "No se pueden editar indicaciones de una cirugía cerrada."
                )
            surgery.instructions = data["instructions"].strip()

        if data.get("confirm"):
            if surgery.status != "planned":
                raise serializers.ValidationError("Solo se puede confirmar una cirugía planificada.")
            surgery.confirmed_at = timezone.now()
            surgery.confirmed_by = request.user
            if surgery.appointment.status == "pending":
                surgery.appointment.status = "confirmed"
                surgery.appointment.save(update_fields=["status", "updated_at"])

        if "status" in data:
            next_status = data["status"]
            if next_status not in ALLOWED_SURGERY_TRANSITIONS[surgery.status]:
                raise serializers.ValidationError(
                    "No se permite pasar la cirugía a ese estado desde su estado actual."
                )
            if next_status == "in_progress" and surgery.status != "in_progress":
                latest_preop = (
                    PreOp.objects.filter(clinic=clinic, surgery=surgery)
                    .order_by("-evaluated_at", "-created_at")
                    .first()
                )
                if not latest_preop or latest_preop.result != "fit":
                    raise serializers.ValidationError(
                        "Se requiere una evaluación prequirúrgica apta antes de iniciar la cirugía."
                    )
                if not surgery.confirmed_at:
                    raise serializers.ValidationError(
                        "Se requiere confirmación operativa antes de iniciar la cirugía."
                    )
                if surgery.appointment.status in ("pending", "confirmed"):
                    surgery.appointment.status = "waiting"
                    surgery.appointment.save(update_fields=["status", "updated_at"])
            elif next_status == "completed" and surgery.status != "completed":
                surgery.appointment.status = "attended"
                surgery.appointment.save(update_fields=["status", "updated_at"])
            elif next_status == "cancelled" and surgery.status != "cancelled":
                surgery.appointment.status = "cancelled"
                surgery.appointment.save(update_fields=["status", "updated_at"])
            surgery.status = next_status

        surgery.save()
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="surgery.update",
            entity="Surgery",
            entity_id=surgery.pk,
        )
        surgery = self.base_queryset().get(pk=surgery.pk)
        return Response(SurgerySerializer(surgery).data)

    @action(detail=True, methods=["post"], url_path="preops")
    @transaction.atomic
    def record_preop(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        if request.user.role == User.Role.RECEPTIONIST:
            raise PermissionDenied(
                "Solo profesionales o administración pueden registrar evaluaciones prequirúrgicas."
            )
        surgery = self.get_object()
        if surgery.status in ("completed", "cancelled"):
            raise serializers.ValidationError(
                "No se pueden cargar evaluaciones en una cirugía cerrada."
            )

        serializer = PreOpCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if request.user.role == User.Role.VETERINARIAN:
            try:
                evaluator = Veterinarian.objects.for_user(request.user).get(
                    user=request.user, active=True
                )
            except Veterinarian.DoesNotExist:
                raise PermissionDenied("No hay un profesional activo asociado a esta cuenta.")
        else:
            vet_id = data.get("veterinarian_id")
            if not vet_id:
                raise serializers.ValidationError("Seleccioná el profesional que realizó la evaluación.")
            try:
                evaluator = Veterinarian.objects.for_user(request.user).get(
                    pk=vet_id, active=True, user__is_active=True
                )
            except Veterinarian.DoesNotExist:
                raise serializers.ValidationError("El profesional seleccionado no está disponible.")

        preop = PreOp.objects.create(
            clinic=clinic,
            surgery=surgery,
            veterinarian=evaluator,
            evaluated_at=timezone.now(),
            result=data["result"],
            findings=data["findings"],
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="surgery.preop.create",
            entity="PreOp",
            entity_id=preop.pk,
        )
        preop = PreOp.objects.select_related("veterinarian__user").get(pk=preop.pk)
        return Response(PreOpSerializer(preop).data, status=status.HTTP_201_CREATED)
