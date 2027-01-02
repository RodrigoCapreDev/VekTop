from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Max
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from accounts.models import AuditEvent, User, Veterinarian
from appointments.models import Appointment, Room
from appointments.reminders import sync_appointment_email_reminder
from appointments.serializers import resolve_booking_slot
from appointments.views import (
    clinic_day_start,
    parse_date_param,
    parse_uuid_param,
    require_admin,
)
from billing.registers import payment_session
from billing.models import Payment, ServiceOrder
from catalog.models import Estimate, EstimateLine, Item
from clinical.models import Encounter
from clinics.models import Clinic
from clinics.views import active_branch
from patients.models import Pet
from .models import PreOp, Surgery, SurgeryReport, SurgeryType
from .serializers import (
    ALLOWED_ESTIMATE_TRANSITIONS,
    ALLOWED_SURGERY_TRANSITIONS,
    DepositCreateSerializer,
    DepositSerializer,
    EstimateCreateSerializer,
    EstimateSerializer,
    EstimateStatusSerializer,
    PreOpCreateSerializer,
    PreOpSerializer,
    SurgeryCreateSerializer,
    SurgeryReportCreateSerializer,
    SurgeryReportSerializer,
    SurgerySerializer,
    SurgeryTypeSerializer,
    SurgeryUpdateSerializer,
    surgery_deposit_net,
)


def ensure_surgery_encounter(clinic, surgery):
    appt = surgery.appointment
    encounter, _ = Encounter.objects.get_or_create(
        appointment=appt,
        defaults={
            "clinic": clinic,
            "pet": appt.pet,
            "owner": appt.owner,
            "veterinarian": appt.veterinarian,
            "room": appt.room,
            "opened_at": timezone.now(),
            "kind": "surgery",
            "status": "open",
        },
    )
    ServiceOrder.objects.get_or_create(
        encounter=encounter,
        defaults={
            "clinic": clinic,
            "owner": encounter.owner,
            "status": "open",
            "currency": "ARS",
        },
    )
    return encounter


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
            .prefetch_related(
                "preop_set__veterinarian__user",
                "estimate_set__estimateline_set",
                "estimate_set__payment_set__received_by",
                "estimate_set__payment_set__refund_set",
                "surgeryreport_set__surgeon__user",
            )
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
            ("room_id", "appointment__room_id"),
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
                pk=data["pet_id"], owner__active=True
            )
        except Pet.DoesNotExist:
            raise serializers.ValidationError("El paciente seleccionado no está disponible.")
        if pet.deceased_on is not None:
            raise serializers.ValidationError("No se puede programar una cirugía para un paciente fallecido.")
        if not pet.active:
            raise serializers.ValidationError("El paciente seleccionado no está disponible.")

        try:
            surgery_type = SurgeryType.objects.for_user(request.user).get(
                pk=data["surgery_type_id"], active=True
            )
        except SurgeryType.DoesNotExist:
            raise serializers.ValidationError("El tipo de cirugía seleccionado no está disponible.")

        try:
            surgeon = Veterinarian.objects.for_user(request.user).select_related("user").get(
                Veterinarian.schedulable(), pk=data["veterinarian_id"], active=True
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
        sync_appointment_email_reminder(appointment)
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
                raise PermissionDenied(
                    "La confirmación operativa corresponde a recepción o administración."
                )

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
                accepted_est = Estimate.objects.filter(
                    clinic=clinic, surgery=surgery, status="accepted"
                ).first()
                if accepted_est is None:
                    raise serializers.ValidationError(
                        "Se requiere un presupuesto aceptado antes de iniciar la cirugía."
                    )
                if surgery_deposit_net(surgery) < accepted_est.deposit_required:
                    raise serializers.ValidationError(
                        "La seña requerida todavía no está cubierta."
                    )
                if not surgery.confirmed_at:
                    raise serializers.ValidationError(
                        "Se requiere confirmación operativa antes de iniciar la cirugía."
                    )
                if surgery.appointment.status in ("pending", "confirmed"):
                    surgery.appointment.status = "waiting"
                    surgery.appointment.save(update_fields=["status", "updated_at"])
                ensure_surgery_encounter(clinic, surgery)
            elif next_status == "completed" and surgery.status != "completed":
                if not SurgeryReport.objects.filter(clinic=clinic, surgery=surgery).exists():
                    raise serializers.ValidationError(
                        "Guardá el parte quirúrgico firmado antes de finalizar la cirugía."
                    )
                encounter = ensure_surgery_encounter(clinic, surgery)
                if encounter.status != "closed":
                    encounter.status = "closed"
                    encounter.closed_at = timezone.now()
                    encounter.save(update_fields=["status", "closed_at", "updated_at"])
                surgery.appointment.status = "attended"
                surgery.appointment.save(update_fields=["status", "updated_at"])
            elif next_status == "cancelled" and surgery.status != "cancelled":
                surgery.appointment.status = "cancelled"
                surgery.appointment.save(update_fields=["status", "updated_at"])
            surgery.status = next_status

        surgery.save()
        sync_appointment_email_reminder(surgery.appointment)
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
                raise serializers.ValidationError(
                    "Seleccioná el profesional que realizó la evaluación."
                )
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

    @action(detail=True, methods=["post"], url_path="estimates")
    @transaction.atomic
    def create_estimate(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        if request.user.role == User.Role.VETERINARIAN:
            raise PermissionDenied(
                "Solo administración o recepción pueden emitir presupuestos quirúrgicos."
            )
        surgery = self.get_object()
        if surgery.status in ("completed", "cancelled"):
            raise serializers.ValidationError(
                "No se pueden crear presupuestos para una cirugía cerrada."
            )

        serializer = EstimateCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if data["status"] == "accepted" and Estimate.objects.filter(
            clinic=clinic, surgery=surgery, status="accepted"
        ).exists():
            raise serializers.ValidationError(
                "Ya existe un presupuesto aceptado para esta cirugía."
            )

        next_version = (
            Estimate.objects.filter(clinic=clinic, surgery=surgery).aggregate(v=Max("version"))["v"]
            or 0
        ) + 1
        now_ts = timezone.now()
        estimate = Estimate.objects.create(
            clinic=clinic,
            surgery=surgery,
            version=next_version,
            status=data["status"],
            currency="ARS",
            issued_at=now_ts if data["status"] in ("issued", "accepted") else None,
            valid_until=data.get("valid_until"),
            accepted_at=now_ts if data["status"] == "accepted" else None,
            deposit_required=data["deposit_required"],
        )

        default_item = None
        for line in data["lines"]:
            if line.get("item_id"):
                try:
                    item = Item.objects.for_user(request.user).get(pk=line["item_id"], active=True)
                except Item.DoesNotExist:
                    raise serializers.ValidationError("El ítem del catálogo no está disponible.")
            else:
                if default_item is None:
                    code = f"QX-{surgery.surgery_type.code}"
                    default_item, _ = Item.objects.get_or_create(
                        clinic=clinic,
                        code=code,
                        defaults={
                            "name": surgery.surgery_type.name,
                            "kind": "service",
                            "unit": "procedimiento",
                            "current_price": line["unit_price"],
                        },
                    )
                item = default_item
            EstimateLine.objects.create(
                clinic=clinic,
                estimate=estimate,
                item=item,
                description=line["description"],
                quantity=line["quantity"],
                unit_price=line["unit_price"],
            )

        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="surgery.estimate.create",
            entity="Estimate",
            entity_id=estimate.pk,
        )
        estimate = Estimate.objects.prefetch_related("estimateline_set").get(pk=estimate.pk)
        return Response(EstimateSerializer(estimate).data, status=status.HTTP_201_CREATED)

    @action(
        detail=True,
        methods=["patch"],
        url_path=r"estimates/(?P<estimate_id>[0-9a-fA-F-]{36})",
    )
    @transaction.atomic
    def update_estimate(self, request, pk=None, estimate_id=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        if request.user.role == User.Role.VETERINARIAN:
            raise PermissionDenied(
                "Solo administración o recepción pueden actualizar presupuestos."
            )
        surgery = self.get_object()
        try:
            estimate = Estimate.objects.get(pk=estimate_id, clinic=clinic, surgery=surgery)
        except Estimate.DoesNotExist:
            return Response(status=status.HTTP_404_NOT_FOUND)

        serializer = EstimateStatusSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        next_status = serializer.validated_data["status"]
        if next_status not in ALLOWED_ESTIMATE_TRANSITIONS[estimate.status]:
            raise serializers.ValidationError("Transición de estado de presupuesto inválida.")
        if next_status == "accepted" and Estimate.objects.filter(
            clinic=clinic, surgery=surgery, status="accepted"
        ).exclude(pk=estimate.pk).exists():
            raise serializers.ValidationError(
                "Ya existe otro presupuesto aceptado para esta cirugía."
            )

        now_ts = timezone.now()
        estimate.status = next_status
        if next_status in ("issued", "accepted") and not estimate.issued_at:
            estimate.issued_at = now_ts
        if next_status == "accepted" and not estimate.accepted_at:
            estimate.accepted_at = now_ts
        estimate.save(update_fields=["status", "issued_at", "accepted_at", "updated_at"])

        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="surgery.estimate.update",
            entity="Estimate",
            entity_id=estimate.pk,
        )
        estimate = Estimate.objects.prefetch_related("estimateline_set").get(pk=estimate.pk)
        return Response(EstimateSerializer(estimate).data)

    @action(detail=True, methods=["post"], url_path="deposits")
    @transaction.atomic
    def record_deposit(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        if request.user.role == User.Role.VETERINARIAN:
            raise PermissionDenied("Solo administración o recepción pueden registrar señas.")
        surgery = self.get_object()
        if surgery.status in ("completed", "cancelled"):
            raise serializers.ValidationError(
                "No se pueden registrar señas en una cirugía cerrada."
            )

        accepted = Estimate.objects.filter(
            clinic=clinic, surgery=surgery, status="accepted"
        ).first()
        if accepted is None:
            raise serializers.ValidationError(
                "Primero se requiere un presupuesto aceptado para registrar una seña."
            )

        serializer = DepositCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        payment = Payment.objects.create(
            cash_session=payment_session(clinic, request.data),
            clinic=clinic,
            owner=surgery.appointment.owner,
            estimate=accepted,
            kind="deposit",
            paid_at=timezone.now(),
            method=data["method"],
            currency=accepted.currency,
            amount=data["amount"],
            reference=data["reference"].strip(),
            received_by=request.user,
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="surgery.deposit.create",
            entity="Payment",
            entity_id=payment.pk,
        )
        payment = Payment.objects.select_related("received_by").prefetch_related("refund_set").get(
            pk=payment.pk
        )
        return Response(DepositSerializer(payment).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="reports")
    @transaction.atomic
    def sign_report(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        if request.user.role == User.Role.RECEPTIONIST:
            raise PermissionDenied(
                "Solo profesionales o administración pueden firmar partes quirúrgicos."
            )
        surgery = self.get_object()
        if surgery.status not in ("in_progress", "completed"):
            raise serializers.ValidationError(
                "El parte quirúrgico se carga cuando la cirugía está en curso o finalizada."
            )

        serializer = SurgeryReportCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if request.user.role == User.Role.VETERINARIAN:
            try:
                surgeon = Veterinarian.objects.for_user(request.user).get(
                    user=request.user, active=True
                )
            except Veterinarian.DoesNotExist:
                raise PermissionDenied("No hay un profesional activo asociado a esta cuenta.")
        else:
            vet_id = data.get("surgeon_id") or surgery.appointment.veterinarian_id
            try:
                surgeon = Veterinarian.objects.for_user(request.user).get(
                    pk=vet_id, active=True, user__is_active=True
                )
            except Veterinarian.DoesNotExist:
                raise serializers.ValidationError("El cirujano seleccionado no está disponible.")

        next_version = (
            SurgeryReport.objects.filter(clinic=clinic, surgery=surgery).aggregate(v=Max("version"))[
                "v"
            ]
            or 0
        ) + 1
        if next_version > 1 and not data["amendment_reason"].strip():
            raise serializers.ValidationError(
                "Indicá el motivo de corrección para registrar una nueva versión del parte."
            )

        encounter = ensure_surgery_encounter(clinic, surgery)
        report = SurgeryReport.objects.create(
            clinic=clinic,
            surgery=surgery,
            encounter=encounter,
            version=next_version,
            surgeon=surgeon,
            started_at=data["started_at"],
            ended_at=data["ended_at"],
            outcome=data["outcome"],
            complications=data["complications"].strip(),
            aftercare=data["aftercare"].strip(),
            signed_at=timezone.now(),
            amendment_reason=data["amendment_reason"].strip(),
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="surgery.report.sign",
            entity="SurgeryReport",
            entity_id=report.pk,
        )
        report = SurgeryReport.objects.select_related("surgeon__user").get(pk=report.pk)
        return Response(SurgeryReportSerializer(report).data, status=status.HTTP_201_CREATED)
