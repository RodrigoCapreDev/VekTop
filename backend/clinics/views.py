from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AuditEvent, User
from .models import Branch, Clinic


class SettingsInput(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    address = serializers.CharField(max_length=255)
    phone = serializers.CharField(max_length=40)


class ClinicSettingsView(APIView):
    def branch(self, user):
        if not user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")
        try:
            return Branch.objects.for_user(user).get(active=True)
        except (Branch.DoesNotExist, Branch.MultipleObjectsReturned):
            raise PermissionDenied("Se requiere una única sede activa.")

    def get(self, request):
        branch = self.branch(request.user)
        return Response(
            {
                "name": branch.clinic.name,
                "address": branch.address,
                "phone": branch.phone,
                "user": request.user.full_name,
                "role": request.user.role,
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
        branch = self.branch(user)
        clinic.name = values["name"]
        clinic.save(update_fields=["name", "updated_at"])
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
