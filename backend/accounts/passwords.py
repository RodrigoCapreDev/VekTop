from rest_framework.exceptions import ValidationError

MIN_USER_PASSWORD_LENGTH = 8
MAX_USER_PASSWORD_LENGTH = 128


def validate_user_password(password):
    value = "" if password is None else str(password)
    if len(value) < MIN_USER_PASSWORD_LENGTH or not value.strip():
        raise ValidationError(
            f"La contraseña debe tener al menos {MIN_USER_PASSWORD_LENGTH} caracteres."
        )
    if len(value) > MAX_USER_PASSWORD_LENGTH:
        raise ValidationError(
            f"La contraseña no puede superar los {MAX_USER_PASSWORD_LENGTH} caracteres."
        )
    return value
