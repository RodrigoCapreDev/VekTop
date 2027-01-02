from decimal import Decimal

from django.db import transaction
from django.db.models import BigIntegerField, Max
from django.db.models.functions import Cast, Substr
from django.utils import timezone
from rest_framework import serializers

from clinics.models import Clinic
from .models import Breed, Owner, Pet, Species


class PetOwnerSerializer(serializers.ModelSerializer):
    phone = serializers.RegexField(r"[0-9]", max_length=180, error_messages={
        "invalid": "Ingresá un teléfono válido."
    })

    class Meta:
        model = Owner
        fields = ["id", "full_name", "phone", "email", "document"]


class OwnerSerializer(PetOwnerSerializer):
    pets_count = serializers.SerializerMethodField()
    pets = serializers.SerializerMethodField()

    class Meta(PetOwnerSerializer.Meta):
        fields = ["id", "full_name", "phone", "email", "document", "pets_count", "pets"]

    def get_pets_count(self, obj):
        if hasattr(obj, "prefetched_active_pets"):
            return len(obj.prefetched_active_pets)
        if hasattr(obj, "active_pets_count"):
            return obj.active_pets_count
        return obj.pet_set.filter(active=True).count()

    def get_pets(self, obj):
        if not self.context.get("include_pets"):
            return None
        if hasattr(obj, "prefetched_active_pets"):
            rows = obj.prefetched_active_pets
        else:
            rows = obj.pet_set.filter(active=True).select_related("species").order_by("name", "id")
        return [{"id": str(p.id), "name": p.name, "species": p.species.name} for p in rows]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not self.context.get("include_pets"):
            data.pop("pets", None)
        return data


class PetSerializer(serializers.ModelSerializer):
    owner = PetOwnerSerializer(required=False)
    owner_id = serializers.UUIDField(required=False)
    species = serializers.CharField(max_length=180)
    breed = serializers.CharField(max_length=180, required=False, allow_blank=True)
    reference_weight_kg = serializers.DecimalField(
        max_digits=8, decimal_places=2, min_value=Decimal("0.01"), allow_null=True, required=False
    )

    class Meta:
        model = Pet
        fields = [
            "id", "record_number", "name", "owner", "owner_id", "species", "breed", "coat_color",
            "birth_date", "estimated_birth", "sex", "neutered", "reference_weight_kg",
            "alert", "notes", "deceased_on", "active",
        ]
        read_only_fields = ["record_number", "deceased_on", "active"]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["species"] = instance.species.name
        data["breed"] = instance.breed.name if instance.breed else ""
        return data

    def validate_birth_date(self, value):
        if value and value > timezone.localdate():
            raise serializers.ValidationError("El nacimiento no puede estar en el futuro.")
        return value

    def validate(self, data):
        if not self.instance and "owner" not in data and "owner_id" not in data:
            raise serializers.ValidationError("Seleccioná un cliente o ingresá sus datos.")
        if "owner" in data and self.instance and data.get("owner_id") != self.instance.owner_id:
            raise serializers.ValidationError("Para cambiar de cliente, enviá solo su identificador.")
        if not self.instance and "owner" in data and "owner_id" in data:
            raise serializers.ValidationError("Seleccioná un cliente o creá uno nuevo.")
        return data

    def resolve_relations(self, data, clinic):
        if "owner_id" in data:
            try:
                owner = Owner.objects.for_user(self.context["request"].user).get(
                    pk=data.pop("owner_id"), active=True
                )
            except Owner.DoesNotExist:
                raise serializers.ValidationError("El cliente seleccionado no está disponible.")
            if "owner" in data:
                OwnerSerializer().update(owner, data.pop("owner"))
            data["owner"] = owner
        elif "owner" in data:
            data["owner"] = Owner.objects.create(clinic=clinic, **data["owner"])

        if "species" in data:
            species, _ = Species.objects.get_or_create(clinic=clinic, name=data["species"])
            if not species.active:
                raise serializers.ValidationError("La especie está inactiva.")
            data["species"] = species
            if self.instance and self.instance.species_id != species.id:
                data.setdefault("breed", "")
        if "breed" in data:
            name = data.pop("breed")
            data["breed"] = None
            if name:
                species = data.get("species") or self.instance.species
                breed, _ = Breed.objects.get_or_create(clinic=clinic, species=species, name=name)
                if not breed.active:
                    raise serializers.ValidationError("La raza está inactiva.")
                data["breed"] = breed

    @transaction.atomic
    def create(self, validated_data):
        clinic = Clinic.objects.select_for_update().get(pk=validated_data["clinic"].pk)
        self.resolve_relations(validated_data, clinic)
        # El bloqueo por clínica serializa la asignación incluso en altas simultáneas.
        numbers = Pet.objects.filter(clinic=clinic, record_number__regex=r"^HC-[0-9]{1,15}$")
        last = numbers.aggregate(last=Max(Cast(Substr("record_number", 4), BigIntegerField())))["last"] or 0
        return Pet.objects.create(record_number=f"HC-{last + 1}", **validated_data)

    def update(self, instance, validated_data):
        self.resolve_relations(validated_data, instance.clinic)
        return super().update(instance, validated_data)
