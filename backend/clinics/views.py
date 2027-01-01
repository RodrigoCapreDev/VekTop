from django.db import transaction
from django.utils.timezone import now
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AuditEvent, User, Veterinarian
from appointments.models import Reminder
from .mail import email_delivery_enabled
from .models import Branch, Clinic


class SettingsInput(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    address = serializers.CharField(max_length=255)
    phone = serializers.CharField(max_length=40)
    email_notifications_enabled = serializers.BooleanField(required=False)


def active_branch(user):
    if not user.clinic.active:
        raise PermissionDenied("La clínica está inactiva.")
    try:
        return Branch.objects.for_user(user).get(active=True)
    except (Branch.DoesNotExist, Branch.MultipleObjectsReturned):
        raise PermissionDenied("Se requiere una única sede activa.")


class ClinicSettingsView(APIView):
    def get(self, request):
        branch = active_branch(request.user)
        license_number = None
        veterinarian_id = None
        veterinarian_specialty = None
        if request.user.role == User.Role.VETERINARIAN:
            try:
                vet = Veterinarian.objects.for_user(request.user).get(user=request.user, active=True)
            except Veterinarian.DoesNotExist:
                raise PermissionDenied("No hay un profesional activo asociado a esta cuenta.")
            license_number = vet.license
            veterinarian_id = str(vet.pk)
            veterinarian_specialty = vet.specialty
        return Response(
            {
                "name": branch.clinic.name,
                "address": branch.address,
                "phone": branch.phone,
                "email_notifications_enabled": branch.clinic.email_notifications_enabled,
                "email_service_configured": email_delivery_enabled(),
                "user": request.user.full_name,
                "user_id": str(request.user.pk),
                "email": request.user.email,
                "role": request.user.role,
                "veterinarian_id": veterinarian_id,
                "veterinarian_license": license_number,
                "veterinarian_specialty": veterinarian_specialty,
            }
        )

    @transaction.atomic
    def put(self, request):
        user = request.user
        if user.role != User.Role.ADMIN:
            raise PermissionDenied("Solo administración puede editar la clínica.")
        serializer = SettingsInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        clinic = Clinic.objects.select_for_update().get(pk=user.clinic_id)
        branch = active_branch(user)
        clinic.name = values["name"]
        clinic_fields = ["name", "updated_at"]
        if "email_notifications_enabled" in values:
            enabled = values["email_notifications_enabled"]
            if clinic.email_notifications_enabled != enabled:
                clinic.email_notifications_enabled = enabled
                clinic_fields.append("email_notifications_enabled")
                if not enabled:
                    Reminder.objects.filter(
                        clinic=clinic, channel="email", status="pending"
                    ).update(status="cancelled", updated_at=now())
        clinic.save(update_fields=clinic_fields)
        branch.address = values["address"]
        branch.phone = values["phone"]
        branch.save(update_fields=["address", "phone", "updated_at"])
        AuditEvent.objects.create(
            clinic=clinic,
            actor=user,
            action="clinic.settings.update",
            entity="Branch",
            entity_id=branch.pk,
        )
        return self.get(request)
