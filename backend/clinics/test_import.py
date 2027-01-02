import json
from datetime import date
from io import BytesIO

from django.core import signing
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from openpyxl import Workbook
from rest_framework.test import APIClient

from catalog.models import Item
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

    def test_legacy_16_column_csv_without_owner_id(self):
        # Exact 16-column header exported from external veterinary software (Latin-1/cp1252 encoded)
        legacy_header = (
            'ID,Nombre,Especie,Raza,Sexo,"Fecha de Nacimiento",Color,Castrado,Reproductor,'
            '"Fecha de Defunción","Próxima Vacuna","Última Visita","Nombre del Dueño",'
            '"Teléfono del Dueño","Email del Dueño","Fecha de Alta"\n'
        )
        legacy_rows = (
            '1001,Milo,Canino,Mestizo,Macho,15/04/2021,Marrón,Sí,No,,2027-06-01,2026-11-10,"María Gómez",11-5555-1234,maria@example.com,2021-05-01\n'
            '1002,Nina,Felino,Siamés,H,2020-09-20,Crema,No,Sí,,,2026-10-05,"María Gómez",11-5555-1234,-,2021-05-01\n'
            '1003,Toby,Canino,Caniche,M,2012-03-10,Blanco,Sí,No,2025-08-14,,2025-08-14,"Carlos Pérez",,no tiene,2015-01-12\n'
        )
        raw_bytes = (legacy_header + legacy_rows).encode("cp1252")
        mapping = {
            "ficha": "ID",
            "paciente": "Nombre",
            "especie": "Especie",
            "raza": "Raza",
            "sexo": "Sexo",
            "nacimiento": "Fecha de Nacimiento",
            "color": "Color",
            "castrado": "Castrado",
            "reproductor": "Reproductor",
            "defuncion": "Fecha de Defunción",
            "proxima_vacuna": "Próxima Vacuna",
            "ultima_visita": "Última Visita",
            "tutor": "Nombre del Dueño",
            "telefono": "Teléfono del Dueño",
            "email": "Email del Dueño",
            "fecha_alta": "Fecha de Alta",
        }
        upload = lambda: SimpleUploadedFile("pacientes.csv", raw_bytes)
        inspected = self.client.post(
            self.url, {"action": "inspect", "file": upload()}, format="multipart"
        )
        self.assertEqual(inspected.status_code, 200, inspected.data)
        self.assertEqual(inspected.data["rows"], 3)

        preview = self.client.post(
            self.url,
            {"action": "preview", "file": upload(), "mapping": json.dumps(mapping)},
            format="multipart",
        )
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(preview.data["errors"], [])
        self.assertEqual(preview.data["owners"], 2)
        self.assertEqual(preview.data["pets"], 3)
        self.assertEqual(preview.data["deceased"], 1)
        self.assertTrue(preview.data["proof"])

        applied = self.client.post(
            self.url,
            {
                "action": "apply",
                "file": upload(),
                "mapping": json.dumps(mapping),
                "proof": preview.data["proof"],
            },
            format="multipart",
        )
        self.assertEqual(applied.status_code, 201, applied.data)
        self.assertEqual(Owner.objects.filter(clinic=self.clinic).count(), 2)
        maria = Owner.objects.get(clinic=self.clinic, full_name="María Gómez")
        carlos = Owner.objects.get(clinic=self.clinic, full_name="Carlos Pérez")
        self.assertEqual(maria.pets_count if hasattr(maria, "pets_count") else Pet.objects.filter(owner=maria).count(), 2)
        self.assertEqual(carlos.phone, "")
        self.assertEqual(carlos.email, "")

        milo = Pet.objects.get(clinic=self.clinic, record_number="1001")
        nina = Pet.objects.get(clinic=self.clinic, record_number="1002")
        toby = Pet.objects.get(clinic=self.clinic, record_number="1003")
        self.assertEqual(milo.coat_color, "Marrón")
        self.assertTrue(milo.neutered)
        self.assertTrue(milo.active)
        self.assertIn("Próxima vacuna (migración): 01/06/2027", milo.notes)
        self.assertFalse(nina.neutered)
        self.assertIn("Reproductor: Sí", nina.notes)
        self.assertFalse(toby.active)
        self.assertEqual(toby.deceased_on, date(2025, 8, 14))
        self.assertNotIn("Fallecido:", toby.notes)

        # Verify & revert still work cleanly
        batch_id = applied.data["id"]
        self.assertTrue(self.client.post(self.url, {"action": "verify", "batch": str(batch_id)}).data["matches"])
        self.assertEqual(self.undo(batch_id).status_code, 200)
        self.assertFalse(Pet.objects.exists() or Owner.objects.exists())

    def test_platform_catalog_import_verify_and_revert(self):
        csv_data = (
            "codigo;nombre;rubro;unidad;precio\n"
            ";Consulta clínica;Consultas;consulta;22.000\n"
            ";Vacuna séxtuple;Vacunas;dosis;$ 24.500,50\n"
            ";Alimento 15kg;Alimentos;bolsa;58000\n"
        ).encode("utf-8")
        mapping = json.dumps(
            {"codigo": "codigo", "nombre": "nombre", "rubro": "rubro", "unidad": "unidad", "precio": "precio"}
        )
        upload = lambda: SimpleUploadedFile("catalogo.csv", csv_data)
        preview = self.client.post(
            self.url,
            {"action": "preview", "dataset": "catalog", "file": upload(), "mapping": mapping},
            format="multipart",
        )
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(preview.data["created"], 3)
        self.assertTrue(preview.data["proof"])

        applied = self.client.post(
            self.url,
            {
                "action": "apply",
                "dataset": "catalog",
                "file": upload(),
                "mapping": mapping,
                "proof": preview.data["proof"],
            },
            format="multipart",
        )
        self.assertEqual(applied.status_code, 201, applied.data)
        self.assertEqual(applied.data["dataset"], "catalog")
        self.assertEqual(applied.data["items"], 3)
        self.assertEqual(Item.objects.filter(clinic=self.clinic).count(), 3)

        batch_id = applied.data["id"]
        self.assertTrue(self.client.post(self.url, {"action": "verify", "batch": str(batch_id)}).data["matches"])
        self.assertEqual(self.undo(batch_id).status_code, 200)
        self.assertEqual(Item.objects.filter(clinic=self.clinic).count(), 0)
