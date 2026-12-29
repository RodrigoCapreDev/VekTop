from django.urls import include, path
from rest_framework.routers import SimpleRouter

from patients.views import OwnerViewSet, PetViewSet
from rest_framework_simplejwt.views import TokenRefreshView

from accounts.views import LoginView
from clinics.views import ClinicSettingsView

router = SimpleRouter()
router.register("owners", OwnerViewSet, basename="owner")
router.register("patients", PetViewSet, basename="patient")

urlpatterns = [
    path("api/", include(router.urls)),
    path("api/auth/login/", LoginView.as_view(), name="login"),
    path("api/auth/refresh/", TokenRefreshView.as_view(), name="refresh"),
    path("api/clinic/", ClinicSettingsView.as_view(), name="clinic-settings"),
]
