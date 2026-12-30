from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed


class ClinicAuthentication(JWTAuthentication):
    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if not user.clinic.active:
            raise AuthenticationFailed("Clínica inactiva.")
        return user


def active_user(user):
    return bool(user and user.is_active and user.clinic.active)
