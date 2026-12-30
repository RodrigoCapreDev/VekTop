from decimal import Decimal

from django.db import transaction
from django.db.models import Q
from rest_framework import serializers, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from accounts.models import AuditEvent, User
from clinics.models import Clinic
from .models import Item


class ItemSerializer(serializers.ModelSerializer):
    code = serializers.CharField(max_length=180)
    name = serializers.CharField(max_length=180)
    kind = serializers.ChoiceField(choices=Item._meta.get_field("kind").choices)
    unit = serializers.CharField(max_length=180, required=False, default="unidad")
    current_price = serializers.DecimalField(
        max_digits=16, decimal_places=2, min_value=Decimal("0.00"), required=False, default=Decimal("0.00")
    )
    discount_percent = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=Decimal("0.01"),
        max_value=Decimal("100.00"),
        required=False,
        allow_null=True,
    )
    applies_to_kind = serializers.ChoiceField(
        choices=Item._meta.get_field("applies_to_kind").choices,
        required=False,
        allow_blank=True,
        default="",
    )

    class Meta:
        model = Item
        fields = [
            "id",
            "code",
            "name",
            "kind",
            "unit",
            "current_price",
            "discount_percent",
            "applies_to_kind",
            "active",
        ]
        read_only_fields = ["active"]

    def validate_code(self, value):
        code = value.strip().upper()
        if not code:
            raise serializers.ValidationError("Ingresá un código para el ítem.")
        clinic = self.context["clinic"]
        existing = Item.objects.filter(clinic=clinic, code__iexact=code)
        if self.instance:
            existing = existing.exclude(pk=self.instance.pk)
        if existing.exists():
            raise serializers.ValidationError("Ya existe un ítem en el catálogo con ese código.")
        return code

    def validate_name(self, value):
        name = value.strip()
        if not name:
            raise serializers.ValidationError("Ingresá un nombre para el ítem.")
        return name

    def validate_unit(self, value):
        unit = value.strip()
        if not unit:
            raise serializers.ValidationError("Indicá la unidad (ej. unidad, dosis, consulta).")
        return unit

    def validate(self, data):
        kind = data.get("kind", self.instance.kind if self.instance else "product")
        if kind != "discount":
            data["discount_percent"] = None
            data["applies_to_kind"] = ""
        else:
            if not data.get("unit") and not self.instance:
                data["unit"] = "descuento"
            pct = data.get(
                "discount_percent",
                self.instance.discount_percent if self.instance else None,
            )
            price = data.get(
                "current_price",
                self.instance.current_price if self.instance else Decimal("0.00"),
            )
            if pct is None and (price is None or price <= Decimal("0.00")):
                raise serializers.ValidationError(
                    "Indicá un porcentaje de descuento (1 a 100%) o un importe fijo mayor a cero."
                )
        return data


class ItemViewSet(viewsets.ModelViewSet):
    serializer_class = ItemSerializer
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        if not request.user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            if request.user.role != User.Role.ADMIN:
                raise PermissionDenied("Solo administración puede editar el catálogo.")

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["clinic"] = self.request.user.clinic
        return context

    def get_queryset(self):
        qs = Item.objects.for_user(self.request.user)
        include_inactive = self.request.query_params.get("include_inactive") in ("1", "true")
        if not include_inactive:
            qs = qs.filter(active=True)
        kind = (self.request.query_params.get("kind") or "").strip()
        if kind in ("service", "supply", "product", "discount"):
            qs = qs.filter(kind=kind)
        q = (self.request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(code__icontains=q) | Q(name__icontains=q) | Q(unit__icontains=q))
        return qs.order_by("name", "id")

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer):
        item = serializer.save(clinic=self.request.user.clinic)
        AuditEvent.objects.create(
            clinic=self.request.user.clinic,
            actor=self.request.user,
            action="catalog.item.create",
            entity="Item",
            entity_id=item.pk,
        )

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        return super().update(request, *args, **kwargs)

    def perform_update(self, serializer):
        item = serializer.save()
        AuditEvent.objects.create(
            clinic=self.request.user.clinic,
            actor=self.request.user,
            action="catalog.item.update",
            entity="Item",
            entity_id=item.pk,
        )

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        item = self.get_object()
        item.active = False
        item.save(update_fields=["active", "updated_at"])
        AuditEvent.objects.create(
            clinic=self.request.user.clinic,
            actor=self.request.user,
            action="catalog.item.archive",
            entity="Item",
            entity_id=item.pk,
        )
        return Response(status=204)
