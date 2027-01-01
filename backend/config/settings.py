import os
from pathlib import Path
from secrets import token_urlsafe
from urllib.parse import quote

from django.core.exceptions import ImproperlyConfigured


def required(name):
    value = os.getenv(name)
    if not value or not value.strip():
        raise ImproperlyConfigured(f"Falta la variable {name}")
    return value


def csv(name, default=""):
    return [s.strip() for s in os.getenv(name, default).split(",") if s.strip()]


PRODUCTION = os.getenv("DJANGO_ENV") == "production"
PLATFORM_REQUIRE_TOTP = os.getenv("PLATFORM_REQUIRE_TOTP", "0") == "1"
PLATFORM_MIN_PASSWORD_LENGTH = max(8, int(os.getenv("PLATFORM_MIN_PASSWORD_LENGTH", "8")))
DEBUG = not PRODUCTION and os.getenv("DJANGO_DEBUG") == "1"
ALLOWED_HOSTS = csv("DJANGO_ALLOWED_HOSTS", "" if PRODUCTION else "localhost,127.0.0.1")
CORS_ALLOWED_ORIGINS = csv("CORS_ALLOWED_ORIGINS")
CSRF_TRUSTED_ORIGINS = csv("CSRF_TRUSTED_ORIGINS")
CORS_URLS_REGEX = r"^/api/.*$"

if PRODUCTION:
    if not ALLOWED_HOSTS or "*" in ALLOWED_HOSTS:
        raise ImproperlyConfigured("Definí los hosts de producción en DJANGO_ALLOWED_HOSTS")
    if any(not origin.startswith("https://") or "*" in origin
           for origin in CORS_ALLOWED_ORIGINS + CSRF_TRUSTED_ORIGINS):
        raise ImproperlyConfigured("Se requieren orígenes HTTPS explícitos")
    # Gunicorn solo recibe tráfico de la red privada del proxy.
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = True
    SECURE_HSTS_SECONDS = 86400
    # HSTS de 1 día solo en el host de la API, sin incluir subdominios ni precarga.
    SILENCED_SYSTEM_CHECKS = ["security.W005", "security.W021"]
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
else:
    for key in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
        if os.getenv(key):
            ALLOWED_HOSTS.append(os.environ[key])

WSGI_APPLICATION = "config.wsgi.application"
ROOT_URLCONF = "config.urls"
INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.staticfiles",
    "anymail",
    "corsheaders",
    "rest_framework",
    "clinics",
    "accounts",
    "patients",
    "appointments",
    "clinical",
    "surgery",
    "catalog",
    "billing",
    "purchases",
]
AUTH_USER_MODEL = "accounts.User"
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
STATIC_URL = "/static/"
STATIC_ROOT = Path(os.getenv("STATIC_ROOT", Path(__file__).resolve().parent.parent / "staticfiles"))

if PRODUCTION or os.getenv("POSTGRES_HOST"):
    SECRET_KEY = required("DJANGO_SECRET_KEY")
    if PRODUCTION and (len(SECRET_KEY) < 50 or len(set(SECRET_KEY)) < 5 or SECRET_KEY.startswith("django-insecure-")):
        raise ImproperlyConfigured("Usá una DJANGO_SECRET_KEY aleatoria de al menos 50 caracteres")
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "HOST": required("POSTGRES_HOST"),
            "PORT": os.getenv("POSTGRES_PORT", "5432"),
            "OPTIONS": {"sslmode": os.getenv("POSTGRES_SSLMODE", "require")},
            "NAME": required("POSTGRES_DB"),
            "USER": required("POSTGRES_USER"),
            "PASSWORD": required("POSTGRES_PASSWORD"),
        }
    }
else:
    # Solo para la demo y las comprobaciones aisladas sin PostgreSQL.
    SECRET_KEY = os.getenv("DJANGO_SECRET_KEY") or token_urlsafe(64)
    DATABASES = {"default": {"ENGINE": "django.db.backends.dummy"}}

LANGUAGE_CODE = "es-ar"
TIME_ZONE = "America/Argentina/Buenos_Aires"
USE_TZ = True
CELERY_TIMEZONE = TIME_ZONE
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True
CELERY_TASK_IGNORE_RESULT = True

if PRODUCTION:
    redis_auth = quote(required("REDIS_PASSWORD"), safe="")
    CELERY_BROKER_URL = f"redis://:{redis_auth}@redis:6379/0"
else:
    CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL")

# Correo transaccional (dummy por defecto hasta configurar proveedor en .env).
EMAIL_PROVIDER = os.getenv("EMAIL_PROVIDER", "dummy").strip().lower()
EMAIL_TIMEOUT = max(5, int(os.getenv("EMAIL_TIMEOUT", "15")))
DEFAULT_FROM_EMAIL = os.getenv("DEFAULT_FROM_EMAIL", "VetLine <avisos@mail.vetline.app>").strip()
SERVER_EMAIL = DEFAULT_FROM_EMAIL
EMAIL_REPLY_TO = os.getenv("EMAIL_REPLY_TO", "").strip()
FRONTEND_PUBLIC_URL = os.getenv("FRONTEND_PUBLIC_URL", "https://vetline.app").strip().rstrip("/")
FRONTEND_PANEL_URL = os.getenv("FRONTEND_PANEL_URL", "https://panel.vetline.app").strip().rstrip("/")
EMAIL_BRAND_LOGO_URL = os.getenv(
    "EMAIL_BRAND_LOGO_URL", "https://vetline.app/brand/logo-horizontal-light.png"
).strip()
PASSWORD_RESET_TIMEOUT = max(300, int(os.getenv("PASSWORD_RESET_TIMEOUT", "3600")))
REMINDER_LEAD_HOURS = max(1, int(os.getenv("REMINDER_LEAD_HOURS", "24")))

if EMAIL_PROVIDER == "resend":
    EMAIL_BACKEND = "anymail.backends.resend.EmailBackend"
    ANYMAIL = {
        "RESEND_API_KEY": required("RESEND_API_KEY"),
        "REQUESTS_TIMEOUT": EMAIL_TIMEOUT,
    }
elif EMAIL_PROVIDER == "ses":
    EMAIL_BACKEND = "anymail.backends.amazon_ses.EmailBackend"
    ANYMAIL = {
        "AMAZON_SES_CLIENT_PARAMS": {
            "region_name": os.getenv("AWS_SES_REGION", "sa-east-1").strip() or "sa-east-1",
            "aws_access_key_id": required("AWS_ACCESS_KEY_ID"),
            "aws_secret_access_key": required("AWS_SECRET_ACCESS_KEY"),
        }
    }
elif EMAIL_PROVIDER == "console":
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
elif EMAIL_PROVIDER in ("", "dummy"):
    EMAIL_PROVIDER = "dummy"
    EMAIL_BACKEND = "django.core.mail.backends.dummy.EmailBackend"
else:
    raise ImproperlyConfigured(
        f"EMAIL_PROVIDER inválido: {EMAIL_PROVIDER}. Usá dummy, console, resend o ses."
    )

CELERY_BEAT_SCHEDULE = {
    "dispatch-appointment-email-reminders": {
        "task": "appointments.tasks.dispatch_due_reminders",
        "schedule": 300.0,
    },
}


REST_FRAMEWORK = {
    "DEFAULT_THROTTLE_RATES": {"login": "10/min"},
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "clinics.authentication.ClinicAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
}

SIMPLE_JWT = {"USER_AUTHENTICATION_RULE": "clinics.authentication.active_user"}
