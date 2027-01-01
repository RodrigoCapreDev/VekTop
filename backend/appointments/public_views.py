from zoneinfo import ZoneInfo

from django.core import signing
from django.db import transaction
from django.utils.timezone import now
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import AuditEvent
from appointments.models import Appointment
from appointments.reminders import load_confirmation_token, sync_appointment_email_reminder
from clinics.models import Clinic


def _public_payload(appt):
    tz = ZoneInfo(appt.clinic.timezone)
    local_start = appt.starts_at.astimezone(tz)
    local_end = appt.ends_at.astimezone(tz)
    branch = appt.room.branch
    is_past = appt.starts_at <= now()
    return {
        "clinic_name": appt.clinic.name,
        "branch_address": branch.address,
        "branch_phone": branch.phone,
        "pet_name": appt.pet.name,
        "species": appt.pet.species.name,
        "veterinarian_name": appt.veterinarian.user.full_name,
        "room_name": appt.room.name,
        "day": local_start.date().isoformat(),
        "start_local": local_start.strftime("%H:%M"),
        "end_local": local_end.strftime("%H:%M"),
        "status": appt.status,
        "is_past": is_past,
        "can_confirm": not is_past and appt.status == "pending",
        "can_cancel": not is_past and appt.status in ("pending", "confirmed"),
    }


def _resolve_appointment(token):
    try:
        appt_id, expected_start = load_confirmation_token(token)
    except (signing.BadSignature, ValueError):
        return None

    appt = (
        Appointment.objects.select_related(
            "clinic",
            "pet__species",
            "owner",
            "veterinarian__user",
            "room__branch",
            "surgery",
        )
        .filter(pk=appt_id, clinic__active=True)
        .first()
    )
    if not appt or appt.starts_at.isoformat() != expected_start:
        return None
    return appt


class PublicActionInput(serializers.Serializer):
    action = serializers.ChoiceField(choices=["confirm", "cancel"])


class PublicAppointmentConfirmView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def finalize_response(self, *args, **kwargs):
        response = super().finalize_response(*args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def get(self, request, token):
        appt = _resolve_appointment(token)
        if not appt:
            return Response(
                {"detail": "Este enlace de turno no es válido o venció."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(_public_payload(appt))

    @transaction.atomic
    def post(self, request, token):
        serializer = PublicActionInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        action = serializer.validated_data["action"]

        try:
            appt_id, expected_start = load_confirmation_token(token)
        except (signing.BadSignature, ValueError):
            return Response(
                {"detail": "Este enlace de turno no es válido o venció."},
                status=status.HTTP_404_NOT_FOUND,
            )

        clinic_id = (
            Appointment.objects.filter(pk=appt_id, clinic__active=True)
            .values_list("clinic_id", flat=True)
            .first()
        )
        if not clinic_id:
            return Response(
                {"detail": "Este enlace de turno no es válido o venció."},
                status=status.HTTP_404_NOT_FOUND,
            )
        clinic = Clinic.objects.select_for_update().get(pk=clinic_id)
        appt = (
            Appointment.objects.select_for_update(of=("self",))
            .select_related(
                "clinic",
                "pet__species",
                "owner",
                "veterinarian__user",
                "room__branch",
                "surgery",
            )
            .filter(pk=appt_id, clinic=clinic)
            .first()
        )
        if not appt or not clinic.active or appt.starts_at.isoformat() != expected_start:
            return Response(
                {"detail": "Este enlace de turno no es válido o venció."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if appt.starts_at <= now():
            raise ValidationError("El horario del turno ya pasó.")

        try:
            linked_surgery = appt.surgery
        except Appointment.surgery.RelatedObjectDoesNotExist:
            linked_surgery = None

        if action == "confirm":
            if appt.status == "confirmed":
                return Response(_public_payload(appt))
            if appt.status != "pending":
                raise ValidationError("Este turno ya no se puede confirmar desde el enlace.")
            appt.status = "confirmed"
            appt.save(update_fields=["status", "updated_at"])
            AuditEvent.objects.create(
                clinic=clinic,
                actor=None,
                action="appointments.public_confirm",
                entity="Appointment",
                entity_id=appt.pk,
            )
            return Response(_public_payload(appt))

        if appt.status == "cancelled":
            return Response(_public_payload(appt))
        if appt.status not in ("pending", "confirmed"):
            raise ValidationError("Este turno ya no se puede cancelar desde el enlace.")
        if linked_surgery and linked_surgery.status == "in_progress":
            raise ValidationError("No se puede cancelar un turno con cirugía en curso.")

        appt.status = "cancelled"
        appt.save(update_fields=["status", "updated_at"])
        if linked_surgery and linked_surgery.status == "planned":
            linked_surgery.status = "cancelled"
            linked_surgery.save(update_fields=["status", "updated_at"])
        sync_appointment_email_reminder(appt)
        AuditEvent.objects.create(
            clinic=clinic,
            actor=None,
            action="appointments.public_cancel",
            entity="Appointment",
            entity_id=appt.pk,
        )
        return Response(_public_payload(appt))
