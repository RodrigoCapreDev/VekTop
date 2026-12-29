from rest_framework import serializers

from accounts.models import Veterinarian
from .models import Room, Shift

WEEKDAYS = {
    1: "Lunes",
    2: "Martes",
    3: "Miércoles",
    4: "Jueves",
    5: "Viernes",
    6: "Sábado",
    7: "Domingo",
}


class RoomSerializer(serializers.ModelSerializer):
    name = serializers.CharField(max_length=180)
    kind = serializers.ChoiceField(
        choices=Room._meta.get_field("kind").choices,
        default="consultation",
    )

    class Meta:
        model = Room
        fields = ["id", "name", "kind"]

    def validate_name(self, value):
        name = value.strip()
        if not name:
            raise serializers.ValidationError("Ingresá un nombre para el consultorio.")
        branch = self.context["branch"]
        existing = Room.objects.filter(clinic=branch.clinic, branch=branch, name__iexact=name)
        if self.instance:
            existing = existing.exclude(pk=self.instance.pk)
        if existing.exists():
            raise serializers.ValidationError(
                "Ya existe una sala registrada con ese nombre en esta sede."
            )
        return name


class ShiftSerializer(serializers.ModelSerializer):
    veterinarian_id = serializers.UUIDField(read_only=True)
    veterinarian_name = serializers.CharField(source="veterinarian.user.full_name", read_only=True)
    room_id = serializers.UUIDField(read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True)
    start_local = serializers.TimeField(format="%H:%M", read_only=True)
    end_local = serializers.TimeField(format="%H:%M", read_only=True)

    class Meta:
        model = Shift
        fields = [
            "id",
            "veterinarian_id",
            "veterinarian_name",
            "room_id",
            "room_name",
            "weekday",
            "start_local",
            "end_local",
            "slot_minutes",
            "valid_from",
            "valid_to",
        ]


class ShiftInputSerializer(serializers.Serializer):
    weekday = serializers.IntegerField(min_value=1, max_value=7)
    veterinarian_id = serializers.UUIDField()
    room_id = serializers.UUIDField()
    start_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"])
    end_local = serializers.TimeField(input_formats=["%H:%M", "%H:%M:%S"])
    slot_minutes = serializers.IntegerField(min_value=1, max_value=720, default=30)

    def validate_start_local(self, value):
        if value.second or value.microsecond:
            raise serializers.ValidationError("Usá horarios en formato HH:MM.")
        return value

    def validate_end_local(self, value):
        if value.second or value.microsecond:
            raise serializers.ValidationError("Usá horarios en formato HH:MM.")
        return value

    def validate(self, data):
        if data["end_local"] <= data["start_local"]:
            day = WEEKDAYS[data["weekday"]]
            raise serializers.ValidationError(f"{day} · El fin debe ser posterior al inicio.")
        return data


class WeeklyScheduleInputSerializer(serializers.Serializer):
    shifts = ShiftInputSerializer(many=True)

    def validate_shifts(self, rows):
        user = self.context["request"].user
        branch = self.context["branch"]

        vets = {
            vet.id: vet
            for vet in Veterinarian.objects.for_user(user)
            .filter(active=True, user__is_active=True)
            .select_related("user")
        }
        rooms = {
            room.id: room
            for room in Room.objects.for_user(user).filter(branch=branch, active=True)
        }

        resolved = []
        for row in rows:
            vet = vets.get(row["veterinarian_id"])
            if vet is None:
                raise serializers.ValidationError("El profesional seleccionado no está disponible.")
            room = rooms.get(row["room_id"])
            if room is None:
                raise serializers.ValidationError("El consultorio seleccionado no está disponible.")
            entry = {**row, "veterinarian": vet, "room": room}
            for other in resolved:
                if (
                    other["weekday"] == entry["weekday"]
                    and other["start_local"] < entry["end_local"]
                    and entry["start_local"] < other["end_local"]
                ):
                    day = WEEKDAYS[entry["weekday"]]
                    if other["veterinarian_id"] == entry["veterinarian_id"]:
                        raise serializers.ValidationError(
                            f"{day} · {vet.user.full_name} ya tiene asignada la franja "
                            f"{other['start_local']:%H:%M}–{other['end_local']:%H:%M}."
                        )
                    if other["room_id"] == entry["room_id"]:
                        raise serializers.ValidationError(
                            f"{day} · {room.name} ya tiene asignada la franja "
                            f"{other['start_local']:%H:%M}–{other['end_local']:%H:%M}."
                        )
            resolved.append(entry)
        return resolved
