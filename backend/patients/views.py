import unicodedata
from datetime import date
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import CharField, Count, Exists, F, Func, OuterRef, Prefetch, Q, Value
from django.db.models.functions import Coalesce
from django.utils.timezone import now
from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from accounts.models import AuditEvent
from appointments.models import Appointment, Reminder
from clinics.models import Clinic
from surgery.models import Surgery
from .models import Owner, Pet, Vaccination
from .serializers import OwnerSerializer, PetSerializer

ACCENT_FROM = "áéíóúàèìòùâêîôûäëïöüñÁÉÍÓÚÀÈÌÒÙÂÊÎÔÛÄËÏÖÜÑ"
ACCENT_TO = "aeiouaeiouaeiouaeiounAEIOUAEIOUAEIOUAEIOUN"


def _fold_text(value):
    text = unicodedata.normalize("NFD", str(value or "").strip().lower())
    return "".join(ch for ch in text if unicodedata.category(ch) != "Mn")


def _fold_field(field_name):
    return Func(
        Coalesce(F(field_name), Value("")),
        Value(ACCENT_FROM),
        Value(ACCENT_TO),
        function="TRANSLATE",
        output_field=CharField(),
    )


def _parse_positive_int(raw, default, *, maximum):
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return default
    return max(1, min(maximum, value))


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
        if isinstance(record, Pet) and record.deceased_on is not None:
            raise serializers.ValidationError("Este paciente ya está registrado como fallecido.")
        record.active = False
        record.save(update_fields=["active", "updated_at"])
        return Response(status=204)

    def _finalize_slice(self, queryset, request):
        return queryset

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        params = request.query_params
        if "page" in params or "page_size" in params:
            page_size = _parse_positive_int(params.get("page_size"), 50, maximum=200)
            total = queryset.count()
            total_pages = max(1, (total + page_size - 1) // page_size)
            page = min(_parse_positive_int(params.get("page"), 1, maximum=100000), total_pages)
            start = (page - 1) * page_size
            rows = self._finalize_slice(queryset[start : start + page_size], request)
            serializer = self.get_serializer(rows, many=True)
            return Response(
                {
                    "count": total,
                    "page": page,
                    "page_size": page_size,
                    "total_pages": total_pages,
                    "results": serializer.data,
                }
            )
        if "limit" in params:
            limit = _parse_positive_int(params.get("limit"), 25, maximum=200)
            rows = self._finalize_slice(queryset[:limit], request)
            serializer = self.get_serializer(rows, many=True)
            return Response(serializer.data)
        rows = self._finalize_slice(queryset, request)
        serializer = self.get_serializer(rows, many=True)
        return Response(serializer.data)


class OwnerViewSet(DirectoryViewSet):
    serializer_class = OwnerSerializer

    def get_serializer_context(self):
        context = super().get_serializer_context()
        include_pets = self.request.query_params.get("include_pets") in ("1", "true")
        context["include_pets"] = include_pets
        return context

    def _active_pets_prefetch(self):
        return Prefetch(
            "pet_set",
            queryset=Pet.objects.for_user(self.request.user)
            .filter(active=True)
            .select_related("species")
            .only("id", "owner_id", "name", "species__name")
            .order_by("name", "id"),
            to_attr="prefetched_active_pets",
        )

    def _finalize_slice(self, queryset, request):
        include_pets = request.query_params.get("include_pets") in ("1", "true")
        ids = list(queryset.values_list("pk", flat=True))
        if not ids:
            return []
        base = Owner.objects.for_user(request.user).filter(pk__in=ids)
        if include_pets:
            base = base.prefetch_related(self._active_pets_prefetch())
        else:
            base = base.annotate(active_pets_count=Count("pet", filter=Q(pet__active=True)))
        by_id = {obj.pk: obj for obj in base}
        return [by_id[pk] for pk in ids if pk in by_id]

    def get_queryset(self):
        user = self.request.user
        qs = Owner.objects.for_user(user).filter(active=True)
        if self.action != "list":
            qs = qs.annotate(active_pets_count=Count("pet", filter=Q(pet__active=True)))

        email = self.request.query_params.get("has_email")
        if email == "1":
            qs = qs.exclude(email="")
        elif email == "0":
            qs = qs.filter(email="")

        has_pets = (self.request.query_params.get("has_pets") or "").strip().lower()
        if has_pets in ("1", "true", "yes"):
            qs = qs.filter(
                Exists(Pet.objects.filter(clinic=user.clinic, owner_id=OuterRef("pk"), active=True))
            )
        elif has_pets in ("0", "false", "no"):
            qs = qs.filter(
                ~Exists(Pet.objects.filter(clinic=user.clinic, owner_id=OuterRef("pk"), active=True))
            )

        q = (self.request.query_params.get("q") or "").strip()
        if q:
            qs = qs.annotate(_name_fold=_fold_field("full_name"))
            for raw_term in q.split()[:6]:
                term = _fold_text(raw_term)
                if not term:
                    continue
                pet_match = Exists(
                    Pet.objects.filter(
                        clinic=user.clinic,
                        owner_id=OuterRef("pk"),
                        active=True,
                    )
                    .annotate(_pet_fold=_fold_field("name"))
                    .filter(_pet_fold__icontains=term)
                )
                qs = qs.filter(
                    Q(_name_fold__icontains=term)
                    | Q(phone__icontains=raw_term)
                    | Q(email__icontains=raw_term)
                    | Q(document__icontains=raw_term)
                    | pet_match
                )
        return qs.order_by("full_name", "id")


class PetViewSet(DirectoryViewSet):
    serializer_class = PetSerializer

    @action(detail=True, methods=["get"])
    def vaccinations(self, request, pk=None):
        rows = Vaccination.objects.for_user(request.user).filter(pet=self.get_object()).order_by("-administered_on", "id")
        return Response(list(rows.values("id", "vaccine__name", "administered_on", "dose", "lot", "source", "next_due_on")))

    @action(detail=True, methods=["post"], url_path="deceased")
    @transaction.atomic
    def mark_deceased(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        pet = self.get_object()
        current = now()
        clinic_today = current.astimezone(ZoneInfo(clinic.timezone)).date()
        raw_date = request.data.get("deceased_on")
        if raw_date in (None, ""):
            deceased_on = clinic_today
        else:
            try:
                deceased_on = date.fromisoformat(str(raw_date).strip())
            except ValueError:
                raise serializers.ValidationError({"deceased_on": "Ingresá una fecha válida."})
        if deceased_on > clinic_today:
            raise serializers.ValidationError({"deceased_on": "La fecha de fallecimiento no puede ser futura."})
        if pet.birth_date and deceased_on < pet.birth_date:
            raise serializers.ValidationError(
                {"deceased_on": "La fecha de fallecimiento no puede ser anterior al nacimiento."}
            )

        pet.deceased_on = deceased_on
        pet.active = False
        pet.save(update_fields=["deceased_on", "active", "updated_at"])

        future_appts = Appointment.objects.filter(
            clinic=clinic,
            pet=pet,
            status__in=["pending", "confirmed"],
            starts_at__gte=current,
        )
        appt_ids = list(future_appts.values_list("pk", flat=True))
        cancelled_appts = 0
        if appt_ids:
            cancelled_appts = Appointment.objects.filter(clinic=clinic, pk__in=appt_ids).update(
                status="cancelled", updated_at=current
            )
            Surgery.objects.filter(
                clinic=clinic, appointment_id__in=appt_ids, status="planned"
            ).update(status="cancelled", updated_at=current)

        cancelled_reminders = Reminder.objects.filter(
            clinic=clinic, appointment__pet=pet, status="pending"
        ).update(status="cancelled", updated_at=current)

        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="patients.pet.mark_deceased",
            entity="Pet",
            entity_id=pet.pk,
            reason=f"{deceased_on.isoformat()} · {cancelled_appts} turnos cancelados",
        )
        return Response(
            {
                **self.get_serializer(pet).data,
                "cancelled_appointments": cancelled_appts,
                "cancelled_reminders": cancelled_reminders,
            }
        )

    @action(detail=True, methods=["post"], url_path="restore")
    @transaction.atomic
    def restore(self, request, pk=None):
        clinic = Clinic.objects.select_for_update().get(pk=request.user.clinic_id)
        pet = self.get_object()
        if pet.deceased_on is None:
            return Response(self.get_serializer(pet).data)
        pet.deceased_on = None
        pet.active = True
        pet.save(update_fields=["deceased_on", "active", "updated_at"])
        AuditEvent.objects.create(
            clinic=clinic,
            actor=request.user,
            action="patients.pet.restore",
            entity="Pet",
            entity_id=pet.pk,
        )
        return Response(self.get_serializer(pet).data)

    def get_queryset(self):
        qs = Pet.objects.for_user(self.request.user).select_related("owner", "species", "breed")
        if self.action != "list":
            return qs.filter(Q(active=True) | Q(deceased_on__isnull=False))

        status_param = (self.request.query_params.get("status") or "").strip().lower()
        include_deceased = self.request.query_params.get("include_deceased") in ("1", "true")
        if status_param == "deceased":
            qs = qs.filter(deceased_on__isnull=False)
            ordering = ("-deceased_on", "name", "id")
        elif status_param == "all" or include_deceased:
            qs = qs.filter(Q(active=True) | Q(deceased_on__isnull=False))
            ordering = (F("deceased_on").asc(nulls_first=True), "name", "id")
        else:
            qs = qs.filter(active=True, deceased_on__isnull=True)
            ordering = ("name", "id")

        owner_id = (self.request.query_params.get("owner_id") or "").strip()
        if owner_id:
            try:
                qs = qs.filter(owner_id=UUID(owner_id))
            except ValueError:
                return qs.none()

        sexes = set(self.request.query_params.getlist("sex")) & {"male", "female", "unknown"}
        if sexes:
            qs = qs.filter(sex__in=sexes)

        species_filter = Q()
        for raw_species in self.request.query_params.getlist("species"):
            species = raw_species.strip().lower()
            if species in ("dog", "dogs", "perro", "perros", "canino", "caninos"):
                species_filter |= Q(species__name__iexact="Perro") | Q(species__name__iexact="Canino")
            elif species in ("cat", "cats", "gato", "gatos", "felino", "felinos"):
                species_filter |= Q(species__name__iexact="Gato") | Q(species__name__iexact="Felino")
            elif species:
                species_filter |= Q(species__name__iexact=species)
        qs = qs.filter(species_filter)

        q = (self.request.query_params.get("q") or "").strip()
        if q:
            qs = qs.annotate(
                _name_fold=_fold_field("name"),
                _owner_fold=_fold_field("owner__full_name"),
                _breed_fold=_fold_field("breed__name"),
            )
            for raw_term in q.split()[:6]:
                term = _fold_text(raw_term)
                if not term:
                    continue
                qs = qs.filter(
                    Q(_name_fold__icontains=term)
                    | Q(record_number__icontains=raw_term)
                    | Q(_owner_fold__icontains=term)
                    | Q(owner__phone__icontains=raw_term)
                    | Q(owner__email__icontains=raw_term)
                    | Q(owner__document__icontains=raw_term)
                    | Q(_breed_fold__icontains=term)
                )
        return qs.order_by(*ordering)
