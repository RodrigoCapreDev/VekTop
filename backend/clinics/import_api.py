import hashlib
import json
from uuid import UUID

from django.core import signing
from django.db import IntegrityError, transaction
from django.db.models.deletion import ProtectedError
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .import_file import read_file, read_mapping
from .import_plan import ImportPlan, MODELS
from .models import Clinic, ImportBatch, Invitation
from .platform_api import PlatformView, record

SALT = "vektop.import.preview"


def digest(value):
    payload = json.dumps(value, sort_keys=True, default=str, ensure_ascii=False)
    return hashlib.sha256(payload.encode()).hexdigest()


def snapshot(clinic, ids, expected=None):
    result = {}
    for key, model in MODELS.items():
        if expected is None:
            items = model.objects.filter(clinic=clinic, pk__in=ids[key]).select_for_update()
        else:
            items = expected[key]
        result[key] = {str(item.pk): [getattr(item, f.attname) for f in model._meta.concrete_fields]
                       for item in items}
    return digest(result)


def report(batch):
    return {"id": batch.pk, "created": batch.created_at, "actor": batch.actor,
            "owners": len(batch.created_ids["owners"]), "pets": len(batch.created_ids["pets"]),
            "reverted": batch.reverted}


def check_batch(clinic, operator, raw, revert):
    try:
        pk = UUID(str(raw))
    except ValueError:
        raise ValidationError("Lote inválido.")
    batch = get_object_or_404(ImportBatch.objects.select_for_update(), pk=pk, clinic=clinic, reverted=False)
    matches = snapshot(clinic, batch.created_ids) == batch.snapshot
    if not revert:
        return Response({**report(batch), "matches": matches})
    if not matches:
        raise ValidationError("Los registros cambiaron desde la carga. No se revirtió el lote.")
    for key in reversed(MODELS):
        MODELS[key].objects.filter(clinic=clinic, pk__in=batch.created_ids[key]).delete()
    batch.reverted = True
    batch.save()
    record(clinic, operator.email, "Migración revertida", str(pk))
    return Response(report(batch))


class ClinicImports(PlatformView):
    def get(self, request, pk):
        clinic = get_object_or_404(Clinic, pk=pk)
        batches = ImportBatch.objects.filter(clinic=clinic).order_by("-created_at")
        return Response([report(b) for b in batches])

    def post(self, request, pk):
        action = request.data.get("action")
        if action not in ("inspect", "preview", "apply", "verify", "revert"):
            raise ValidationError("Acción inválida.")
        if action not in ("verify", "revert"):
            headers, rows = read_file(request.FILES.get("file"))
            if action == "inspect":
                get_object_or_404(Clinic, pk=pk)
                return Response({"headers": headers, "rows": len(rows), "first": rows[0][1]})
            mapping = read_mapping(request.data.get("mapping"), headers)
        try:
            with transaction.atomic():
                clinic = get_object_or_404(Clinic.objects.select_for_update(), pk=pk)
                if not clinic.active and not Invitation.objects.filter(clinic=clinic, accepted=False).exists():
                    raise ValidationError("La clínica está suspendida.")
                if action in ("verify", "revert"):
                    return check_batch(clinic, request.operator, request.data.get("batch"), action == "revert")
                plan = ImportPlan(clinic, rows, mapping, lock=action == "apply")
                summary = plan.summary()
                proof = digest([pk, request.operator.pk, rows, mapping, summary])
                if action == "preview":
                    token = None
                    if not plan.errors and (summary["owners"] or summary["pets"]):
                        token = signing.dumps(proof, salt=SALT)
                    return Response({**summary, "errors": plan.errors, "sample": plan.sample, "proof": token})
                try:
                    signed = signing.loads(str(request.data.get("proof", "")), salt=SALT, max_age=1800)
                except signing.BadSignature:
                    raise ValidationError("Volvé a validar el archivo antes de confirmar.")
                if signed != proof or plan.errors:
                    raise ValidationError("Los datos cambiaron. Volvé a validar el archivo.")
                ids = plan.write()
                saved = snapshot(clinic, ids)
                if saved != snapshot(clinic, ids, plan.new):
                    raise ValidationError("La verificación de los registros falló. Se canceló la carga.")
                batch = ImportBatch.objects.create(clinic=clinic, actor=request.operator.email,
                                                   created_ids=ids, snapshot=saved)
                record(clinic, request.operator.email, "Migración verificada",
                       f'{batch.pk} · {summary["owners"]} tutores y {summary["pets"]} pacientes')
                return Response(report(batch), status=201)
        except ProtectedError:
            raise ValidationError("Hay datos vinculados al lote. No se eliminó ningún registro.")
        except IntegrityError:
            raise ValidationError("Conflicto con los datos actuales. No se guardaron cambios.")
