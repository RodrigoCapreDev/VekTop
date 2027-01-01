from getpass import getpass

import pyotp
from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email

from clinics.models import Operator


class Command(BaseCommand):
    help = "Alta de operador de plataforma con segundo factor opcional."

    def add_arguments(self, parser):
        parser.add_argument("email")
        parser.add_argument("--disable", action="store_true")

    def handle(self, email, disable, **kwargs):
        email = email.strip().lower()
        validate_email(email)
        if disable:
            if not Operator.objects.filter(email=email).update(active=False):
                raise CommandError("No existe el operador.")
            return
        if Operator.objects.filter(email=email, active=True).exists():
            raise CommandError("Ya existe. Para reemplazarlo, primero deshabilitalo con --disable.")
        minimum = settings.PLATFORM_MIN_PASSWORD_LENGTH
        password = getpass(f"Contraseña (mínimo {minimum} caracteres): ")
        if len(password) < minimum:
            raise CommandError(f"La contraseña debe tener al menos {minimum} caracteres.")
        if password != getpass("Repetir contraseña: "):
            raise CommandError("Las contraseñas no coinciden.")
        secret = ""
        if settings.PLATFORM_REQUIRE_TOTP:
            secret = pyotp.random_base32()
            self.stdout.write(f"Agregá VetLine ({email}) en tu autenticador con esta clave TOTP: {secret}")
            if not pyotp.TOTP(secret).verify(getpass("Código de seis dígitos: ").strip()):
                raise CommandError("Código incorrecto.")
        Operator.objects.update_or_create(email=email, defaults={
            "password": make_password(password), "otp_secret": secret, "active": True,
            "last_step": 0, "failures": 0, "locked_until": None,
        })
        self.stdout.write("Operador habilitado.")
