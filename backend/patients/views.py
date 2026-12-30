from django.db import transaction
from django.db.models import Count, Q
from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from clinics.models import Clinic
from .models import Owner, Pet, Vaccination
from .serializers import OwnerSerializer, PetSerializer


class DirectoryViewSet(viewsets.ModelViewSet):
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        if not request.user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")

    def perform_create(self, serializer):
        serializer.save(clinic=self.request.user.clinic)

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        return super().update(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        record = self.get_object()
        if isinstance(record, Owner) and Pet.objects.for_user(request.user).filter(
            owner=record, active=True
        ).exists():
            raise serializers.ValidationError("El cliente todavía tiene pacientes activos.")
        record.active = False
        record.save(update_fields=["active", "updated_at"])
        return Response(status=204)


class OwnerViewSet(DirectoryViewSet):
    serializer_class = OwnerSerializer

    def get_queryset(self):
        qs = (
            Owner.objects.for_user(self.request.user)
            .filter(active=True)
            .annotate(active_pets_count=Count("pet", filter=Q(pet__active=True)))
            .order_by("full_name", "id")
        )
        q = (self.request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(
                Q(full_name__icontains=q)
                | Q(phone__icontains=q)
                | Q(email__icontains=q)
                | Q(document__icontains=q)
            )
        return qs


class PetViewSet(DirectoryViewSet):
    serializer_class = PetSerializer

    @action(detail=True, methods=["get"])
    def vaccinations(self, request, pk=None):
        rows = Vaccination.objects.for_user(request.user).filter(pet=self.get_object()).order_by("-administered_on", "id")
        return Response(list(rows.values("id", "vaccine__name", "administered_on", "dose", "lot", "source", "next_due_on")))

    def get_queryset(self):
        qs = (
            Pet.objects.for_user(self.request.user)
            .filter(active=True)
            .select_related("owner", "species", "breed")
            .order_by("name", "id")
        )
        q = (self.request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(
                Q(name__icontains=q)
                | Q(record_number__icontains=q)
                | Q(owner__full_name__icontains=q)
                | Q(owner__phone__icontains=q)
                | Q(owner__email__icontains=q)
                | Q(owner__document__icontains=q)
            )
        return qs
