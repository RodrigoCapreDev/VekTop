import hashlib
import json
from decimal import Decimal

from django.core import signing
from django.db import IntegrityError, transaction
from django.db.models import Q
from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from accounts.models import AuditEvent, User
from clinics.import_file import read_file
from clinics.models import Clinic
from .importer import CatalogImportPlan, next_item_code, read_catalog_mapping
from .models import Item

CATALOG_IMPORT_SALT = "vetline.catalog.import.preview"


def _proof_digest(value):
    payload = json.dumps(value, sort_keys=True, default=str, ensure_ascii=False)
    return hashlib.sha256(payload.encode()).hexdigest()


class ItemSerializer(serializers.ModelSerializer):
    code = serializers.CharField(max_length=180, required=False, allow_blank=True)
    name = serializers.CharField(max_length=180)
    kind = serializers.ChoiceField(
        choices=Item._meta.get_field("kind").choices, required=False
    )
    category = serializers.ChoiceField(
        choices=Item.CATEGORY_CHOICES, required=False
    )
    unit = serializers.CharField(max_length=180, required=False, allow_blank=True)
    current_price = serializers.DecimalField(
        max_digits=16,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        default=Decimal("0.00"),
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
            "category",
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
            return ""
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
        return value.strip()

    def validate(self, data):
        creating = self.instance is None
        category = data.get("category")
        kind = data.get("kind")

        if creating:
            if not category and not kind:
                category = "pharmacy"
                kind = "product"
            elif category and not kind:
                kind = Item.CATEGORY_TO_KIND.get(category, "product")
            elif kind and not category:
                category = Item.KIND_DEFAULT_CATEGORY.get(kind, "other")
        else:
            category = category or self.instance.category
            kind = kind or self.instance.kind

        if kind == "discount":
            category = "discount"
        elif category == "discount":
            kind = "discount"

        data["category"] = category
        data["kind"] = kind

        if creating and not data.get("code"):
            data["code"] = next_item_code(self.context["clinic"], category)
        elif not creating and "code" in data and not data["code"]:
            raise serializers.ValidationError({"code": "Ingresá un código para el ítem."})

        if kind != "discount":
            data["discount_percent"] = None
            data["applies_to_kind"] = ""
            if creating and not data.get("unit"):
                data["unit"] = Item.CATEGORY_DEFAULT_UNIT.get(category, "unidad")
            elif not creating and "unit" in data and not data["unit"]:
                raise serializers.ValidationError({"unit": "Indicá la unidad (ej. unidad, dosis, consulta)."})
        else:
            if not data.get("unit") and creating:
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
        category = (self.request.query_params.get("category") or "").strip()
        valid_categories = {choice[0] for choice in Item.CATEGORY_CHOICES}
        if category in valid_categories:
            qs = qs.filter(category=category)
        q = (self.request.query_params.get("q") or "").strip()
        if q:
            qs = qs.filter(
                Q(code__icontains=q)
                | Q(name__icontains=q)
                | Q(unit__icontains=q)
                | Q(category__icontains=q)
            )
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

    @action(detail=False, methods=["post"], url_path="import")
    def bulk_import(self, request):
        action_name = request.data.get("action")
        if action_name not in ("inspect", "preview", "apply"):
            raise ValidationError("Acción inválida.")

        headers, rows = read_file(request.FILES.get("file"))
        if action_name == "inspect":
            return Response({"headers": headers, "rows": len(rows), "first": rows[0][1]})

        mapping = read_catalog_mapping(request.data.get("mapping"), headers)
        default_category = str(request.data.get("default_category") or "").strip()
        update_existing = str(request.data.get("update_existing") or "").lower() in ("1", "true", "yes")

        try:
            with transaction.atomic():
                clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
                plan = CatalogImportPlan(
                    clinic,
                    rows,
                    mapping,
                    default_category=default_category,
                    update_existing=update_existing,
                    lock=action_name == "apply",
                )
                summary = plan.summary()
                proof_key = _proof_digest(
                    [str(clinic.pk), str(request.user.pk), rows, mapping, default_category, update_existing, summary]
                )
                if action_name == "preview":
                    token = None
                    if not plan.errors and (summary["created"] or summary["updated"]):
                        token = signing.dumps(proof_key, salt=CATALOG_IMPORT_SALT)
                    return Response(
                        {**summary, "errors": plan.errors, "sample": plan.sample, "proof": token}
                    )

                try:
                    signed = signing.loads(
                        str(request.data.get("proof", "")), salt=CATALOG_IMPORT_SALT, max_age=1800
                    )
                except signing.BadSignature:
                    raise ValidationError("Volvé a validar el archivo antes de confirmar.")
                if signed != proof_key or plan.errors:
                    raise ValidationError("Los datos cambiaron. Volvé a validar el archivo.")

                plan.write()
                AuditEvent.objects.create(
                    clinic=clinic,
                    actor=request.user,
                    action="catalog.item.import",
                    entity="Clinic",
                    entity_id=clinic.pk,
                    reason=f'{summary["created"]} nuevos · {summary["updated"]} actualizados',
                )
                return Response(summary, status=201)
        except IntegrityError:
            raise ValidationError("Conflicto con códigos existentes en el catálogo. Volvé a validar el archivo.")
