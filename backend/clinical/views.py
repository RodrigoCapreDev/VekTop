from decimal import Decimal, ROUND_HALF_UP

from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from accounts.models import AuditEvent, User, Veterinarian
from appointments.models import Appointment, Room
from appointments.views import parse_uuid_param
from billing.models import ServiceOrder
from clinics.models import Clinic
from clinics.views import active_branch
from patients.models import Pet
from surgery.models import SurgeryReport
from .models import ClinicalNote, Encounter
from .serializers import (
    ClinicalNoteInputSerializer,
    EncounterCreateSerializer,
    EncounterSerializer,
)


def resolve_author(request, raw_author_id=None, fallback_vet=None):
    if request.user.role == User.Role.VETERINARIAN:
        try:
            return Veterinarian.objects.for_user(request.user).get(
                user=request.user, active=True
            )
        except Veterinarian.DoesNotExist:
            raise PermissionDenied("No hay un profesional activo asociado a esta cuenta.")
    vet_id = raw_author_id or (fallback_vet.pk if fallback_vet else None)
    if not vet_id:
        raise serializers.ValidationError("Seleccioná el profesional responsable.")
    try:
        return Veterinarian.objects.for_user(request.user).get(
            pk=vet_id, active=True, user__is_active=True
        )
    except Veterinarian.DoesNotExist:
        raise serializers.ValidationError("El profesional seleccionado no está disponible.")


def save_clinical_note(clinic, encounter, author, note_data, actor):
    latest = (
        ClinicalNote.objects.filter(clinic=clinic, encounter=encounter)
        .order_by("-version")
        .first()
    )
    now_ts = timezone.now()
    should_sign = bool(note_data.get("sign"))

    fields = {
        "author": author,
        "weight_kg": note_data.get("weight_kg"),
        "temperature_c": note_data.get("temperature_c"),
        "reason": note_data["reason"],
        "history": note_data.get("history", "").strip(),
        "general_exam": note_data.get("general_exam", "").strip(),
        "specific_exam": note_data.get("specific_exam", "").strip(),
        "presumptive_diagnosis": note_data.get("presumptive_diagnosis", "").strip(),
        "treatment": note_data.get("treatment", "").strip(),
    }

    if latest is not None and latest.signed_at is None:
        for attr, val in fields.items():
            setattr(latest, attr, val)
        if should_sign:
            latest.signed_at = now_ts
        latest.save()
        note = latest
    else:
        next_version = (
            ClinicalNote.objects.filter(clinic=clinic, encounter=encounter).aggregate(
                v=Max("version")
            )["v"]
            or 0
        ) + 1
        amendment_reason = note_data.get("amendment_reason", "").strip()
        if next_version > 1 and not amendment_reason:
            raise serializers.ValidationError(
                "Indicá el motivo de corrección para registrar una nueva versión sobre una evolución firmada."
            )
        if next_version > 1 and not should_sign:
            raise serializers.ValidationError(
                "Las correcciones sobre evoluciones firmadas deben quedar firmadas."
            )
        note = ClinicalNote.objects.create(
            clinic=clinic,
            encounter=encounter,
            version=next_version,
            signed_at=now_ts if should_sign else None,
            amendment_reason=amendment_reason,
            **fields,
        )

    if should_sign and note.weight_kg is not None:
        newest_encounter = (
            Encounter.objects.filter(clinic=clinic, pet=encounter.pet)
            .order_by("-opened_at", "-created_at")
            .first()
        )
        if newest_encounter and newest_encounter.pk == encounter.pk:
            rounded_weight = Decimal(note.weight_kg).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
            encounter.pet.reference_weight_kg = rounded_weight
            encounter.pet.save(update_fields=["reference_weight_kg", "updated_at"])

    # AuditEvent nunca copia texto clínico.
    AuditEvent.objects.create(
        clinic=clinic,
        actor=actor,
        action="clinical.note.sign" if should_sign else "clinical.note.draft",
        entity="ClinicalNote",
        entity_id=note.pk,
    )
    return note


def close_encounter_record(clinic, encounter, actor):
    if encounter.status == "closed":
        return encounter
    if encounter.kind == "consultation":
        has_signed = ClinicalNote.objects.filter(
            clinic=clinic, encounter=encounter, signed_at__isnull=False
        ).exists()
        if not has_signed:
            raise serializers.ValidationError(
                "Firmá la evolución clínica antes de cerrar la consulta."
            )
    else:
        has_signed = SurgeryReport.objects.filter(clinic=clinic, encounter=encounter).exists()
        if not has_signed:
            raise serializers.ValidationError(
                "Firmá el parte quirúrgico antes de cerrar la atención."
            )

    encounter.status = "closed"
    encounter.closed_at = timezone.now()
    encounter.save(update_fields=["status", "closed_at", "updated_at"])

    if encounter.appointment_id and encounter.appointment.status != "cancelled":
        encounter.appointment.status = "attended"
        encounter.appointment.save(update_fields=["status", "updated_at"])

    AuditEvent.objects.create(
        clinic=clinic,
        actor=actor,
        action="clinical.encounter.close",
        entity="Encounter",
        entity_id=encounter.pk,
    )
    return encounter


class EncounterViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = EncounterSerializer
    http_method_names = ["get", "post", "head", "options"]
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        self._branch = active_branch(request.user)
        if request.method == "POST" and request.user.role == User.Role.RECEPTIONIST:
            raise PermissionDenied(
                "Solo profesionales o administración pueden registrar historia clínica."
            )

    def base_queryset(self):
        return (
            Encounter.objects.for_user(self.request.user)
            .filter(room__branch=self._branch)
            .select_related(
                "clinic",
                "pet__species",
                "owner",
                "veterinarian__user",
                "room",
                "appointment__surgery__surgery_type",
            )
            .prefetch_related(
                "clinicalnote_set__author__user",
                "surgeryreport_set__surgeon__user",
            )
            .order_by("-opened_at", "-created_at")
        )

    def get_queryset(self):
        qs = self.base_queryset()
        if self.action != "list":
            return qs

        params = self.request.query_params
        for param, field in (
            ("pet_id", "pet_id"),
            ("veterinarian_id", "veterinarian_id"),
        ):
            raw = params.get(param)
            if raw:
                parse_uuid_param(raw)
                qs = qs.filter(**{field: raw})

        kind = params.get("kind")
        if kind:
            if kind not in ("consultation", "surgery"):
                raise serializers.ValidationError("Tipo de atención inválido.")
            qs = qs.filter(kind=kind)

        enc_status = params.get("status")
        if enc_status:
            if enc_status not in ("open", "closed"):
                raise serializers.ValidationError("Estado de atención inválido.")
            qs = qs.filter(status=enc_status)

        return qs

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        serializer = EncounterCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        appointment = None
        if data.get("appointment_id"):
            try:
                appointment = (
                    Appointment.objects.for_user(request.user)
                    .select_related("pet__owner", "veterinarian", "room")
                    .get(pk=data["appointment_id"], room__branch=self._branch)
                )
            except Appointment.DoesNotExist:
                raise serializers.ValidationError("El turno seleccionado no está disponible.")
            if appointment.status == "cancelled":
                raise serializers.ValidationError(
                    "No se puede abrir una atención desde un turno cancelado."
                )
            if Encounter.objects.filter(clinic=clinic, appointment=appointment).exists():
                raise serializers.ValidationError("Este turno ya tiene una atención clínica abierta.")
            pet = appointment.pet
            owner = appointment.owner
            vet = appointment.veterinarian
            room = appointment.room
            kind = "surgery" if hasattr(appointment, "surgery") else data["kind"]
            if appointment.status in ("pending", "confirmed"):
                appointment.status = "waiting"
                if appointment.waiting_since is None:
                    appointment.waiting_since = timezone.now()
                appointment.save(update_fields=["status", "waiting_since", "updated_at"])
        else:
            try:
                pet = (
                    Pet.objects.for_user(request.user)
                    .select_related("owner")
                    .get(pk=data["pet_id"], active=True, owner__active=True)
                )
            except Pet.DoesNotExist:
                raise serializers.ValidationError("El paciente seleccionado no está disponible.")
            owner = pet.owner
            vet = resolve_author(request, data.get("veterinarian_id"))
            if data.get("room_id"):
                try:
                    room = Room.objects.for_user(request.user).get(
                        pk=data["room_id"], branch=self._branch, active=True
                    )
                except Room.DoesNotExist:
                    raise serializers.ValidationError(
                        "El consultorio seleccionado no está disponible."
                    )
            else:
                room = (
                    Room.objects.for_user(request.user)
                    .filter(branch=self._branch, active=True)
                    .order_by("name", "id")
                    .first()
                )
                if room is None:
                    raise serializers.ValidationError(
                        "Creá al menos un consultorio activo antes de registrar atenciones."
                    )
            kind = data["kind"]

        encounter = Encounter.objects.create(
            clinic=clinic,
            appointment=appointment,
            pet=pet,
            owner=owner,
            veterinarian=vet,
            room=room,
            opened_at=timezone.now(),
            kind=kind,
            status="open",
        )
        # Al abrir una atención, crear exactamente una comanda.
        ServiceOrder.objects.create(
            clinic=clinic, encounter=encounter, owner=owner, status="open", currency="ARS"
        )
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="clinical.encounter.open",
            entity="Encounter",
            entity_id=encounter.pk,
        )

        note_data = data.get("note")
        if note_data:
            author = resolve_author(request, note_data.get("author_id"), fallback_vet=vet)
            save_clinical_note(clinic, encounter, author, note_data, request.user)
            if note_data.get("close_encounter"):
                close_encounter_record(clinic, encounter, request.user)

        encounter = self.base_queryset().get(pk=encounter.pk)
        return Response(EncounterSerializer(encounter).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="notes")
    @transaction.atomic
    def record_note(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        encounter = self.get_object()
        if encounter.kind != "consultation":
            raise serializers.ValidationError(
                "Las cirugías registran su evolución en el parte quirúrgico."
            )

        serializer = ClinicalNoteInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        note_data = serializer.validated_data

        author = resolve_author(
            request, note_data.get("author_id"), fallback_vet=encounter.veterinarian
        )
        save_clinical_note(clinic, encounter, author, note_data, request.user)
        if note_data.get("close_encounter"):
            close_encounter_record(clinic, encounter, request.user)

        encounter = self.base_queryset().get(pk=encounter.pk)
        return Response(EncounterSerializer(encounter).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="close")
    @transaction.atomic
    def close(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        self._branch = active_branch(request.user)
        encounter = self.get_object()
        close_encounter_record(clinic, encounter, request.user)
        encounter = self.base_queryset().get(pk=encounter.pk)
        return Response(EncounterSerializer(encounter).data)
