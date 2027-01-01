from django.urls import include, path
from rest_framework.routers import SimpleRouter
from rest_framework_simplejwt.views import TokenRefreshView

from accounts.directory import ClinicUserDetail, ClinicUserInvite, ClinicUserList
from accounts.password_reset import PasswordResetConfirmView, PasswordResetRequestView
from accounts.views import LoginView, VeterinarianViewSet
from appointments.public_views import PublicAppointmentConfirmView
from appointments.views import AppointmentViewSet, RoomViewSet, ShiftScheduleView
from billing.views import CashSessionViewSet, PaymentViewSet, ServiceOrderViewSet
from catalog.views import ItemViewSet
from clinical.views import EncounterViewSet
from clinics import platform_api
from clinics.home import HomeView
from clinics.import_api import ClinicImports
from clinics.views import ClinicSettingsView
from patients.views import OwnerViewSet, PetViewSet
from surgery.views import SurgeryTypeViewSet, SurgeryViewSet

router = SimpleRouter()
router.register("owners", OwnerViewSet, basename="owner")
router.register("clients", OwnerViewSet, basename="client")
router.register("patients", PetViewSet, basename="patient")
router.register("veterinarians", VeterinarianViewSet, basename="veterinarian")
router.register("rooms", RoomViewSet, basename="room")
router.register("appointments", AppointmentViewSet, basename="appointment")
router.register("encounters", EncounterViewSet, basename="encounter")
router.register("items", ItemViewSet, basename="item")
router.register("orders", ServiceOrderViewSet, basename="order")
router.register("payments", PaymentViewSet, basename="payment")
router.register("cash-sessions", CashSessionViewSet, basename="cash-session")
router.register("surgery-types", SurgeryTypeViewSet, basename="surgery-type")
router.register("surgeries", SurgeryViewSet, basename="surgery")

urlpatterns = [
    path("api/platform/login/", platform_api.OperatorLogin.as_view()),
    path("api/platform/logout/", platform_api.Logout.as_view()),
    path("api/platform/activate/", platform_api.Activate.as_view()),
    path("api/platform/activate/preview/", platform_api.ActivatePreview.as_view()),
    path("api/platform/clinics/", platform_api.Directory.as_view()),
    path("api/platform/clinics/<uuid:pk>/", platform_api.Detail.as_view()),
    path("api/platform/clinics/<uuid:pk>/imports/", ClinicImports.as_view()),
    path("api/", include(router.urls)),
    path("api/auth/login/", LoginView.as_view(), name="login"),
    path("api/auth/refresh/", TokenRefreshView.as_view(), name="refresh"),
    path("api/auth/password-reset/", PasswordResetRequestView.as_view(), name="password-reset"),
    path(
        "api/auth/password-reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="password-reset-confirm",
    ),
    path(
        "api/public/appointments/<str:token>/",
        PublicAppointmentConfirmView.as_view(),
        name="public-appointment-confirm",
    ),
    path("api/home/", HomeView.as_view()),
    path("api/clinic/", ClinicSettingsView.as_view(), name="clinic-settings"),
    path("api/clinic/users/<uuid:pk>/invite/", ClinicUserInvite.as_view(), name="clinic-user-invite"),
    path("api/clinic/users/<uuid:pk>/", ClinicUserDetail.as_view(), name="clinic-user"),
    path("api/clinic/users/", ClinicUserList.as_view(), name="clinic-users"),
    path("api/shifts/", ShiftScheduleView.as_view(), name="shifts"),
]
