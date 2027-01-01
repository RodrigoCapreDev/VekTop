import uuid
from django.db import models


class Record(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Clinic(Record):
    locality = models.CharField(max_length=120, blank=True)
    plan = models.CharField(max_length=80, blank=True)
    name = models.CharField(max_length=160)
    timezone = models.CharField(max_length=64, default="America/Argentina/Buenos_Aires")
    active = models.BooleanField(default=True)
    email_notifications_enabled = models.BooleanField(default=True)

    def __str__(self):
        return self.name


class ClinicQuerySet(models.QuerySet):
    def for_user(self, user):
        if not user.is_authenticated or not user.is_active or not user.clinic.active:
            return self.none()
        return self.filter(clinic_id=user.clinic_id)


class ClinicRecord(Record):
    clinic = models.ForeignKey(Clinic, on_delete=models.PROTECT)
    objects = ClinicQuerySet.as_manager()

    class Meta:
        abstract = True
        constraints = [
            models.UniqueConstraint(fields=["clinic", "id"], name="%(class)s_clinic_id_key"),
        ]


class Branch(ClinicRecord):
    name = models.CharField(max_length=160)
    address = models.CharField(max_length=255)
    phone = models.CharField(max_length=40)
    active = models.BooleanField(default=True)

    class Meta(ClinicRecord.Meta):
        constraints = ClinicRecord.Meta.constraints + [
            models.UniqueConstraint(fields=["clinic", "name"], name="branch_clinic_name_key"),
        ]


class Operator(Record):
    email = models.EmailField(unique=True)
    password = models.CharField(max_length=128)
    otp_secret = models.CharField(max_length=64)
    last_step = models.BigIntegerField(default=0)
    failures = models.PositiveIntegerField(default=0)
    locked_until = models.DateTimeField(null=True)
    active = models.BooleanField(default=True)


class Invitation(Record):
    clinic = models.OneToOneField(Clinic, on_delete=models.PROTECT)
    recipient = models.OneToOneField("accounts.User", on_delete=models.PROTECT)
    digest = models.CharField(max_length=64, unique=True)
    expires = models.DateTimeField(null=True)
    accepted = models.BooleanField(default=False)


class PlatformEvent(Record):
    clinic = models.ForeignKey(Clinic, on_delete=models.PROTECT)
    actor = models.EmailField()
    action = models.CharField(max_length=80)
    reason = models.CharField(max_length=300, blank=True)


class ImportBatch(Record):
    clinic = models.ForeignKey(Clinic, on_delete=models.PROTECT)
    actor = models.EmailField()
    created_ids = models.JSONField()
    snapshot = models.CharField(max_length=64)
    reverted = models.BooleanField(default=False)
