import json
from io import BytesIO

from django.core import signing
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from openpyxl import Workbook
from rest_framework.test import APIClient

from patients.models import Owner, Pet, Species
from .import_file import FIELDS
from .models import Clinic, ImportBatch, Operator
from .platform_api import SALT

HEADER = ";".join(FIELDS) + "\n"
ROW = "A;Ana;123;;;01;Milo;Gato;Común;Macho;02/05/2020\n"
SECOND = "A;Ana;123;;;02;Luna;Perro;;Hembra;\n"


class MigrationTests(TestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(name="Test")
        self.other = Clinic.objects.create(name="Other")
        self.client = APIClient()
        op = Operator.objects.create(email="op@example.org")
        token = signing.dumps([str(op.pk), op.updated_at.isoformat()], salt=SALT)
        self.client.credentials(HTTP_AUTHORIZATION="Platform " + token)
        self.url = f"/api/platform/clinics/{self.clinic.pk}/imports/"

    def send(self, action="preview", rows=ROW, proof="", excel=False):
        content = (HEADER + rows).encode()
        if excel:
            book = Workbook()
            for line in (HEADER + rows).splitlines():
                book.active.append(line.split(";"))
            buffer = BytesIO()
            book.save(buffer)
            content = buffer.getvalue()
        upload = SimpleUploadedFile("file.xlsx" if excel else "file.csv", content)
        return self.client.post(self.url, dict(action=action, file=upload, proof=proof,
                                mapping=json.dumps({k:k for k in FIELDS})), format="multipart")

    def apply(self, rows=ROW):
        preview = self.send(rows=rows)
        self.assertTrue(preview.data["proof"], preview.data)
        response = self.send("apply", rows, preview.data["proof"])
        self.assertEqual(response.status_code, 201, response.data)
        return response.data["id"]

    def undo(self, pk):
        return self.client.post(self.url, dict(action="revert", batch=str(pk)))

    def test_csv_linkage_and_undo(self):
        self.assertEqual(self.send("inspect").data["rows"], 1)
        self.assertFalse(Owner.objects.exists())
        pk = self.apply(ROW + SECOND)
        self.assertEqual(Owner.objects.count(), 1)
        self.assertEqual(Pet.objects.filter(owner=Owner.objects.get(), clinic=self.clinic).count(), 2)
        self.assertFalse(Pet.objects.filter(clinic=self.other).exists())
        self.assertEqual(self.client.get(self.url).data[0]["pets"], 2)
        self.assertTrue(self.client.post(self.url, dict(action="verify", batch=str(pk))).data["matches"])
        self.assertFalse(self.send().data["proof"])
        self.assertEqual(self.undo(pk).status_code, 200)
        self.assertFalse(Pet.objects.exists() or Owner.objects.exists() or Species.objects.exists())
        self.assertTrue(ImportBatch.objects.get().reverted)

    def test_excel_and_errors(self):
        self.assertTrue(self.send(excel=True).data["proof"])
        self.assertEqual(self.send(rows=ROW.replace("Ana", "=A1"), excel=True).status_code, 400)
        for rows in (ROW + ROW, ROW.replace("2020", "2999"), ROW + SECOND.replace("Ana", "Rosa")):
            response = self.send(rows=rows)
            self.assertFalse(response.data["proof"])
            self.assertTrue(response.data["errors"])
        proof = self.send().data["proof"]
        self.assertEqual(self.send("apply", SECOND, proof).status_code, 400)
        self.assertFalse(Owner.objects.exists())

    def test_linked_and_changed(self):
        pk = self.apply()
        newer = self.apply(SECOND)
        self.assertEqual(self.undo(pk).status_code, 400)
        self.assertEqual(Pet.objects.count(), 2)
        Pet.objects.filter(name="Luna").update(name="Sol")
        self.assertFalse(self.client.post(self.url, dict(action="verify", batch=str(newer))).data["matches"])
        self.assertEqual(self.undo(newer).status_code, 400)
        self.assertEqual(Pet.objects.count(), 2)

    def test_scoping(self):
        proof = self.send().data["proof"]
        self.url = f"/api/platform/clinics/{self.other.pk}/imports/"
        self.assertEqual(self.send("apply", ROW, proof).status_code, 400)
        self.client.credentials()
        self.assertEqual(self.send().status_code, 403)
