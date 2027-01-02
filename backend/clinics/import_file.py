"""Read only the uploaded sheet. No raw file is retained by the application."""
import csv
import io
import json
from datetime import date, datetime
from pathlib import Path
from zipfile import ZipFile

from openpyxl import load_workbook
from rest_framework.exceptions import ValidationError

OWNER_FIELDS = ("id_tutor", "tutor", "telefono", "email", "documento")
PET_FIELDS = (
    "ficha",
    "paciente",
    "especie",
    "raza",
    "sexo",
    "nacimiento",
    "color",
    "castrado",
    "reproductor",
    "defuncion",
    "proxima_vacuna",
    "ultima_visita",
    "fecha_alta",
    "notas",
)
FIELDS = OWNER_FIELDS + PET_FIELDS
LIMIT = 10000


def text(value):
    if isinstance(value, datetime):
        value = value.date()
    if isinstance(value, date):
        return value.isoformat()
    return "" if value is None else str(value).strip()


def decode_csv_bytes(raw_bytes):
    for encoding in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return raw_bytes.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise ValidationError("No se pudo leer la codificación del CSV. Guardalo en UTF-8.")


def detect_delimiter(content):
    first_lines = "\n".join(content.splitlines()[:5])
    try:
        return csv.Sniffer().sniff(first_lines, delimiters=",;\t").delimiter
    except csv.Error:
        first_line = content.splitlines()[0] if content.splitlines() else ""
        counts = [(first_line.count(d), d) for d in (",", ";", "\t")]
        best_count, best_delim = max(counts, key=lambda pair: pair[0])
        return best_delim if best_count > 0 else ","


def excel_rows(stream):
    with ZipFile(stream) as archive:
        if len(archive.filelist) > 400 or sum(f.file_size for f in archive.filelist) > 24000000:
            raise ValidationError("El Excel es demasiado grande. Dividilo en archivos más chicos.")
    stream.seek(0)
    book = load_workbook(stream, read_only=True, keep_links=False)
    try:
        if len(book.worksheets) != 1:
            raise ValidationError("Usá un Excel con una sola hoja.")
        sheet = book.worksheets[0]
        if (sheet.max_column or 0) > 50 or (sheet.max_row or 0) > LIMIT + 1:
            raise ValidationError("Máximo 50 columnas y 10.000 filas de datos.")
        sheet.reset_dimensions()
        for number, row in enumerate(sheet.iter_rows(), 1):
            if any(cell.data_type in ("f", "e") for cell in row):
                raise ValidationError(f"Fila {number}: reemplazá fórmulas o errores por valores.")
            yield [cell.value for cell in row]
    finally:
        book.close()


def read_file(upload):
    if not upload or upload.size > 5 * 1024 * 1024:
        raise ValidationError("Elegí un CSV o XLSX de hasta 5 MB.")
    stream = io.BytesIO(upload.read())
    suffix = Path(upload.name).suffix.lower()
    try:
        if suffix == ".csv":
            content = decode_csv_bytes(stream.getvalue())
            delimiter = detect_delimiter(content)
            source = csv.reader(io.StringIO(content, newline=""), delimiter=delimiter, strict=True)
        elif suffix == ".xlsx":
            source = excel_rows(stream)
        else:
            raise ValidationError("Formato no admitido. Usá CSV o Excel XLSX.")
        rows = []
        for number, values in enumerate(source, 1):
            if number > LIMIT + 1 or len(values) > 50:
                raise ValidationError("Máximo 50 columnas y 10.000 filas de datos.")
            values = list(map(text, values))
            if any("\x00" in value for value in values):
                raise ValidationError(f"Fila {number}: contiene caracteres no válidos.")
            if number == 1:
                headers = values
                if (
                    not headers
                    or not all(headers)
                    or len(set(headers)) != len(headers)
                    or any(len(h) > 100 for h in headers)
                ):
                    raise ValidationError("Usá encabezados únicos, completos y de hasta 100 caracteres.")
            elif any(values):
                if len(values) > len(headers):
                    raise ValidationError(f"Fila {number}: hay columnas sin encabezado.")
                rows.append((number, dict(zip(headers, values))))
    except ValidationError:
        raise
    except Exception as exc:
        raise ValidationError("No se pudo leer el archivo. Revisá el formato y los encabezados.") from exc
    if not rows:
        raise ValidationError("El archivo no tiene filas de datos.")
    return headers, rows


def read_mapping(raw, headers):
    try:
        mapping = json.loads(raw)
    except (TypeError, ValueError):
        raise ValidationError("Revisá la asignación de columnas.")
    if not isinstance(mapping, dict) or any(k not in FIELDS or v not in headers for k, v in mapping.items()):
        raise ValidationError("Hay columnas que no están en el archivo.")
    if len(set(mapping.values())) != len(mapping):
        raise ValidationError("Usá cada columna una sola vez.")
    if "tutor" not in mapping:
        raise ValidationError("Asigná al menos la columna del tutor / dueño.")
    if "id_tutor" in mapping and "telefono" not in mapping:
        raise ValidationError("Si usás ID de tutor, asigná también el teléfono.")
    if any(k in mapping for k in PET_FIELDS) and not all(k in mapping for k in ("ficha", "paciente", "especie")):
        raise ValidationError("Para importar pacientes asigná ficha/ID, paciente y especie.")
    return mapping
