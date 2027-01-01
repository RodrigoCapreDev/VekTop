from rest_framework.exceptions import ValidationError

MIN_USER_PASSWORD_LENGTH = 8
MAX_USER_PASSWORD_LENGTH = 128


def validate_user_password(password):
    value = "" if password is None else str(password)
    if len(value) > MAX_USER_PASSWORD_LENGTH:
        raise ValidationError(
            f"La contraseña no puede superar los {MAX_USER_PASSWORD_LENGTH} caracteres."
        )
    missing = []
    if len(value) < MIN_USER_PASSWORD_LENGTH or not value.strip():
        missing.append(f"al menos {MIN_USER_PASSWORD_LENGTH} caracteres")
    if not any(ch.isupper() for ch in value):
        missing.append("una mayúscula")
    if not any(not ch.isalnum() and not ch.isspace() for ch in value):
        missing.append("un símbolo (por ejemplo ! @ # . - _)")
    if missing:
        if len(missing) == 1:
            detail = missing[0]
        else:
            detail = ", ".join(missing[:-1]) + " y " + missing[-1]
        raise ValidationError(f"La contraseña debe tener {detail}.")
    return value
