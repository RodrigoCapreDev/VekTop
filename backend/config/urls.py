from django.urls import include, path
from rest_framework.routers import SimpleRouter
from rest_framework_simplejwt.views import TokenRefreshView

from accounts.views import LoginView, VeterinarianViewSet
from appointments.views import RoomViewSet, ShiftScheduleView
from clinics.views import ClinicSettingsView
from patients.views import OwnerViewSet, PetViewSet

router = SimpleRouter()
router.register("owners", OwnerViewSet, basename="owner")
router.register("patients", PetViewSet, basename="patient")
router.register("veterinarians", VeterinarianViewSet, basename="veterinarian")
router.register("rooms", RoomViewSet, basename="room")

urlpatterns = [
    path("api/", include(router.urls)),
    path("api/auth/login/", LoginView.as_view(), name="login"),
    path("api/auth/refresh/", TokenRefreshView.as_view(), name="refresh"),
    path("api/clinic/", ClinicSettingsView.as_view(), name="clinic-settings"),
    path("api/shifts/", ShiftScheduleView.as_view(), name="shifts"),
]
