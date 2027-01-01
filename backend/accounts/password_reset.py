from uuid import UUID

from django.contrib.auth.password_validation import (
    CommonPasswordValidator,
    MinimumLengthValidator,
    NumericPasswordValidator,
    UserAttributeSimilarityValidator,
    validate_password,
)
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.models import AuditEvent, User
from accounts.tasks import send_password_reset_email
from clinics.mail import enqueue_email_task


class PublicResetView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def finalize_response(self, *args, **kwargs):
        response = super().finalize_response(*args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class PasswordResetRequestInput(serializers.Serializer):
    email = serializers.EmailField(max_length=254)


class PasswordResetConfirmInput(serializers.Serializer):
    code = serializers.CharField(required=False, allow_blank=True, max_length=256)
    uid = serializers.CharField(required=False, allow_blank=True, max_length=128)
    token = serializers.CharField(required=False, allow_blank=True, max_length=128)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=256)

    def validate(self, data):
        code = (data.get("code") or "").strip()
        uid = (data.get("uid") or "").strip()
        token = (data.get("token") or "").strip()
        if code and not (uid and token) and "." in code:
            uid, _, token = code.partition(".")
        if not uid or not token:
            raise ValidationError("El enlace venció o ya fue utilizado.")
        data["uid"] = uid
        data["token"] = token
        return data


class PasswordResetRequestView(PublicResetView):
    @transaction.atomic
    def post(self, request):
        serializer = PasswordResetRequestInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].strip().lower()
        user = (
            User.objects.select_related("clinic")
            .filter(email__iexact=email, is_active=True, clinic__active=True)
            .first()
        )
        if user:
            uid = urlsafe_base64_encode(force_bytes(str(user.pk)))
            token = default_token_generator.make_token(user)
            AuditEvent.objects.create(
                clinic=user.clinic,
                actor=user,
                action="accounts.password_reset.request",
                entity="User",
                entity_id=user.pk,
            )
            enqueue_email_task(send_password_reset_email, str(user.pk), uid, token)
        return Response({"sent": True})


class PasswordResetConfirmView(PublicResetView):
    @transaction.atomic
    def post(self, request):
        serializer = PasswordResetConfirmInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        uid = serializer.validated_data["uid"]
        token = serializer.validated_data["token"]
        password = serializer.validated_data["password"]

        try:
            user_id = UUID(force_str(urlsafe_base64_decode(uid)))
        except (ValueError, TypeError, OverflowError):
            raise ValidationError("El enlace venció o ya fue utilizado.")

        user = (
            User.objects.select_for_update(of=("self",))
            .select_related("clinic")
            .filter(pk=user_id, is_active=True, clinic__active=True)
            .first()
        )
        if not user or not default_token_generator.check_token(user, token):
            raise ValidationError("El enlace venció o ya fue utilizado.")

        try:
            validate_password(
                password,
                user,
                password_validators=[
                    MinimumLengthValidator(12),
                    CommonPasswordValidator(),
                    NumericPasswordValidator(),
                    UserAttributeSimilarityValidator(user_attributes=("full_name", "email")),
                ],
            )
        except DjangoValidationError as exc:
            raise ValidationError(list(exc.messages)) from exc

        user.set_password(password)
        user.save(update_fields=["password", "updated_at"])
        AuditEvent.objects.create(
            clinic=user.clinic,
            actor=user,
            action="accounts.password_reset.confirm",
            entity="User",
            entity_id=user.pk,
        )
        return Response({"reset": True})
