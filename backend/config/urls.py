from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from accounts.views import LoginView
from clinics.views import ClinicSettingsView

urlpatterns = [
    path("api/auth/login/", LoginView.as_view(), name="login"),
    path("api/auth/refresh/", TokenRefreshView.as_view(), name="refresh"),
    path("api/clinic/", ClinicSettingsView.as_view(), name="clinic-settings"),
]
