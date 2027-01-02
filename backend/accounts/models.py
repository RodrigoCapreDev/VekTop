from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.db.models.functions import Lower
from django.utils.timezone import now

from clinics.models import ClinicQuerySet, ClinicRecord


class UserManager(BaseUserManager.from_queryset(ClinicQuerySet)):
    def create_user(self, email, password=None, **fields):
        if not email or not email.strip():
            raise ValueError("El correo es obligatorio.")
        user = self.model(email=email, **fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password, **fields):
        if "clinic" in fields and not hasattr(fields["clinic"], "pk"):
            fields["clinic_id"] = fields.pop("clinic")
        fields.update(is_staff=True, is_superuser=True, role="admin")
        return self.create_user(email, password, **fields)

    def get_by_natural_key(self, username):
        return self.get(email=username.strip().lower(), clinic__active=True)


class User(ClinicRecord, AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        ADMIN = "admin", "Administración"
        RECEPTIONIST = "receptionist", "Recepción"
        VETERINARIAN = "veterinarian", "Veterinaria"

    full_name = models.CharField(max_length=160)
    email = models.EmailField(unique=True)
    role = models.CharField(max_length=16, choices=Role.choices)
    is_active = models.BooleanField(default=True, db_column="active")
    is_staff = models.BooleanField(default=False)
    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["full_name", "clinic"]

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.UniqueConstraint(Lower("email"), name="user_email_ci"),
            models.CheckConstraint(
                condition=models.Q(role__in=["admin", "receptionist", "veterinarian"]),
                name="user_valid_role",
            ),
        ]

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        super().save(*args, **kwargs)


class Veterinarian(ClinicRecord):
    user = models.OneToOneField(
        User, on_delete=models.PROTECT, null=True, blank=True, limit_choices_to={"role": "veterinarian"}
    )
    schedule_name = models.CharField(max_length=160, blank=True)

    @property
    def full_name(self):
        return self.user.full_name if self.user_id else self.schedule_name

    @staticmethod
    def schedulable(prefix=""):
        return (
            models.Q(**{prefix + "user__is_active": True})
            | models.Q(**{prefix + "user__isnull": True})
            | (models.Q(**{prefix + "user__userinvitation__accepted": False})
               & ~models.Q(**{prefix + "schedule_name": ""}))
        )

    license = models.CharField(max_length=64)
    jurisdiction = models.CharField(max_length=100)
    specialty = models.CharField(max_length=120, blank=True)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.CheckConstraint(
                condition=models.Q(user__isnull=False) | ~models.Q(schedule_name=""),
                name="vet_has_identity",
            ),
            models.UniqueConstraint(fields=["clinic", "jurisdiction", "license"], name="vet_license_key"),
        ]


class AuditEvent(ClinicRecord):
    actor = models.ForeignKey(User, null=True, blank=True, on_delete=models.PROTECT)
    action = models.CharField(max_length=80)
    entity = models.CharField(max_length=80)
    entity_id = models.UUIDField()
    occurred_at = models.DateTimeField(default=now)
    reason = models.TextField(blank=True)


class UserInvitation(ClinicRecord):
    user = models.OneToOneField(User, on_delete=models.PROTECT)
    invited_by = models.ForeignKey(
        User, on_delete=models.PROTECT, related_name="sent_user_invitations"
    )
    digest = models.CharField(max_length=64, unique=True)
    expires = models.DateTimeField()
    accepted = models.BooleanField(default=False)
