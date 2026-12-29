from rest_framework import serializers, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import Veterinarian


class LoginView(TokenObtainPairView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"


class VeterinarianSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(source="user.full_name", read_only=True)

    class Meta:
        model = Veterinarian
        fields = ["id", "full_name", "license", "jurisdiction"]


class VeterinarianViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = VeterinarianSerializer
    lookup_value_regex = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"

    def check_permissions(self, request):
        super().check_permissions(request)
        if not request.user.clinic.active:
            raise PermissionDenied("La clínica está inactiva.")

    def get_queryset(self):
        return (
            Veterinarian.objects.for_user(self.request.user)
            .filter(active=True, user__is_active=True)
            .select_related("user")
            .order_by("user__full_name", "id")
        )
