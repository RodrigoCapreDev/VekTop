import unicodedata
from datetime import datetime
from uuid import uuid5
from zoneinfo import ZoneInfo

from django.core.exceptions import ValidationError as Invalid
from django.core.validators import validate_email
from django.utils.timezone import now
from rest_framework.exceptions import ValidationError

from patients.models import Breed, Owner, Pet, Species
from .import_file import FIELDS, PET_FIELDS


def _norm(value):
    text = unicodedata.normalize("NFD", str(value or "").strip().lower())
    return "".join(ch for ch in text if unicodedata.category(ch) != "Mn")


SEX = {
    "": "unknown",
    "-": "unknown",
    "n/a": "unknown",
    "s/d": "unknown",
    "sin dato": "unknown",
    "desconocido": "unknown",
    "indeterminado": "unknown",
    "macho": "male",
    "m": "male",
    "male": "male",
    "hembra": "female",
    "h": "female",
    "f": "female",
    "female": "female",
    "unknown": "unknown",
}

BOOL_TRUE = frozenset({"si", "s", "true", "1", "yes", "y", "x", "castrado", "castrada", "esterilizado", "esterilizada"})
BOOL_FALSE = frozenset({"no", "n", "false", "0", "entero", "entera"})
EMPTY_PLACEHOLDERS = frozenset({"", "-", "--", "s/d", "sd", "n/a", "na", "sin dato", "no tiene", "ninguno", "ninguna", "null", "none"})

MODELS = {"owners": Owner, "species": Species, "breeds": Breed, "pets": Pet}


def parse_flexible_date(value):
    raw = str(value or "").strip()
    if not raw or _norm(raw) in EMPTY_PLACEHOLDERS:
        return None
    # Strip trailing time portion from timestamps like "2020-05-02 00:00:00" or "2020-05-02T00:00:00"
    date_part = raw.split("T")[0].split(" ")[0].strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d", "%d/%m/%y"):
        try:
            return datetime.strptime(date_part, fmt).date()
        except ValueError:
            continue
    return None


def birth_date(value, today):
    raw = str(value or "").strip()
    if not raw or _norm(raw) in EMPTY_PLACEHOLDERS:
        return None
    parsed = parse_flexible_date(raw)
    if parsed and parsed <= today:
        return parsed
    raise ValueError("Revisá el nacimiento. Usá DD/MM/AAAA y una fecha que no sea futura.")


def parse_optional_bool(value, field_label):
    cleaned = _norm(value)
    if cleaned in EMPTY_PLACEHOLDERS:
        return None
    if cleaned in BOOL_TRUE:
        return True
    if cleaned in BOOL_FALSE:
        return False
    raise ValueError(f"{field_label} no reconocido ({value}). Usá Sí, No o dejalo vacío.")


def clean_optional_email(value):
    raw = str(value or "").strip()
    if _norm(raw) in EMPTY_PLACEHOLDERS:
        return ""
    try:
        validate_email(raw)
    except Invalid:
        raise ValueError("El correo del tutor es inválido.")
    return raw.lower()


def clean_optional_phone(value):
    raw = str(value or "").strip()
    if _norm(raw) in EMPTY_PLACEHOLDERS:
        return ""
    return raw


def identity(owner):
    return (owner.full_name, owner.phone, owner.email, owner.document)


def digits(value):
    return "".join(c for c in str(value or "") if c.isdigit())


def format_date_or_text(value):
    parsed = parse_flexible_date(value)
    if parsed:
        return parsed.strftime("%d/%m/%Y")
    return str(value or "").strip()


class ImportPlan:
    def __init__(self, clinic, rows, mapping, lock=False):
        self.clinic = clinic
        self.mapping = mapping
        self.has_owner_id = "id_tutor" in mapping
        self.today = now().astimezone(ZoneInfo(clinic.timezone)).date()
        self.new = {key: [] for key in MODELS}
        self.errors = []
        self.sample = []
        self.used = {}
        self.deceased = 0
        self.records = set()
        self.pet_keys = set()

        def existing(model):
            qs = model.objects.filter(clinic=clinic)
            return qs.select_for_update() if lock else qs

        self.owners = {}
        self.contacts = {}
        for owner in existing(Owner):
            self.index(owner)
        self.records.update(n.casefold() for n in existing(Pet).values_list("record_number", flat=True))
        self.pet_keys.update(
            (pk, name.casefold(), active)
            for pk, name, active in existing(Pet).values_list("owner_id", "name", "active")
        )
        self.species = {s.name.casefold(): s for s in existing(Species)}
        self.breeds = {(b.species_id, b.name.casefold()): b for b in existing(Breed)}
        for number, raw in rows:
            data = {k: raw.get(mapping.get(k), "") for k in FIELDS}
            try:
                self.add(data)
            except ValueError as exc:
                self.errors.append({"row": number, "message": str(exc)})
            else:
                if len(self.sample) < 10:
                    self.sample.append({"row": number, **data})

    def index(self, owner):
        self.owners[owner.pk] = owner
        for key in self.keys(owner):
            self.contacts[key] = owner.pk

    @staticmethod
    def keys(owner):
        if owner.document:
            yield ("document", "".join(c for c in owner.document.casefold() if c.isalnum()))
        if owner.email:
            yield ("email", owner.email.casefold())
        phone_digits = digits(owner.phone)
        if phone_digits:
            yield ("contact", _norm(owner.full_name), phone_digits)
        else:
            yield ("name_only", _norm(owner.full_name))

    def _resolve_owner_explicit_id(self, data):
        if not data["id_tutor"] or not data["tutor"] or not digits(data["telefono"]):
            raise ValueError("Falta ID, nombre o teléfono válido del tutor.")
        email = clean_optional_email(data["email"])
        pk = uuid5(self.clinic.pk, "import-owner:" + data["id_tutor"])
        owner = Owner(
            pk=pk,
            clinic=self.clinic,
            full_name=data["tutor"],
            phone=data["telefono"],
            email=email,
            document=data["documento"],
        )
        if pk in self.owners:
            previous = self.owners[pk]
            if not previous.active or identity(previous) != identity(owner):
                raise ValueError("El ID de tutor tiene datos distintos o está archivado.")
            return previous
        if any(key in self.contacts for key in self.keys(owner)):
            raise ValueError(
                "Posible tutor duplicado por documento, correo o nombre y teléfono. Revisá su ID."
            )
        self.index(owner)
        self.new["owners"].append(owner)
        return owner

    def _resolve_owner_auto(self, data):
        tutor_name = " ".join(data["tutor"].split())
        if not tutor_name:
            raise ValueError("Falta el nombre del tutor / dueño.")
        phone = clean_optional_phone(data["telefono"])
        email = clean_optional_email(data["email"])
        doc = "" if _norm(data["documento"]) in EMPTY_PLACEHOLDERS else data["documento"].strip()
        phone_digits = digits(phone)
        name_norm = _norm(tutor_name)

        candidate_keys = []
        if doc:
            candidate_keys.append(("document", "".join(c for c in doc.casefold() if c.isalnum())))
        if email:
            candidate_keys.append(("email", email))
        if phone_digits:
            candidate_keys.append(("contact", name_norm, phone_digits))
        else:
            candidate_keys.append(("name_only", name_norm))

        matched_pk = next((self.contacts[k] for k in candidate_keys if k in self.contacts), None)
        if matched_pk is not None:
            previous = self.owners[matched_pk]
            if not previous.active:
                raise ValueError(f"El tutor {previous.full_name} está archivado en la clínica.")
            # If created in this same batch and this row fills in missing contact info, enrich it.
            if previous in self.new["owners"]:
                if not previous.phone and phone:
                    previous.phone = phone
                    self.index(previous)
                if not previous.email and email:
                    previous.email = email
                    self.index(previous)
                if not previous.document and doc:
                    previous.document = doc
                    self.index(previous)
            return previous

        if doc:
            auto_seed = "doc:" + "".join(c for c in doc.casefold() if c.isalnum())
        elif email:
            auto_seed = "email:" + email
        elif phone_digits:
            auto_seed = f"contact:{name_norm}:{phone_digits}"
        else:
            auto_seed = "name:" + name_norm

        pk = uuid5(self.clinic.pk, "import-owner-auto:" + auto_seed)
        if pk in self.owners:
            return self.owners[pk]

        owner = Owner(
            pk=pk,
            clinic=self.clinic,
            full_name=tutor_name,
            phone=phone,
            email=email,
            document=doc,
        )
        self.index(owner)
        self.new["owners"].append(owner)
        return owner

    def add(self, data):
        for k, v in data.items():
            limit = 2000 if k == "notas" else 254 if k == "email" else 100 if k == "color" else 180
            if len(v) > limit:
                raise ValueError(f"Hay un valor demasiado largo en {k}.")

        owner = (
            self._resolve_owner_explicit_id(data)
            if self.has_owner_id
            else self._resolve_owner_auto(data)
        )
        self.used[owner.pk] = owner

        if not any(data[k] for k in PET_FIELDS):
            return
        if not all(data[k] for k in ("ficha", "paciente", "especie")):
            raise ValueError("Falta ficha/ID, nombre del paciente o especie.")

        record = data["ficha"].casefold()
        if record in self.records:
            raise ValueError("Ficha repetida en el archivo o ya registrada en la clínica.")

        sex = SEX.get(_norm(data["sexo"]))
        if not sex:
            raise ValueError("Sexo no reconocido. Usá macho, hembra o dejalo vacío.")

        birth = birth_date(data["nacimiento"], self.today)
        neutered = parse_optional_bool(data["castrado"], "Castrado")
        coat_color = "" if _norm(data["color"]) in EMPTY_PLACEHOLDERS else data["color"].strip()

        defuncion_raw = data["defuncion"].strip()
        defuncion_norm = _norm(defuncion_raw)
        is_deceased = bool(defuncion_raw) and defuncion_norm not in EMPTY_PLACEHOLDERS and defuncion_norm not in BOOL_FALSE
        deceased_on = parse_flexible_date(defuncion_raw) if is_deceased else None
        pet_active = not is_deceased

        pet_key = (owner.pk, data["paciente"].casefold(), pet_active)
        if pet_active and pet_key in self.pet_keys:
            raise ValueError("Ya hay un paciente con ese nombre para el mismo tutor.")

        notes_parts = []
        if is_deceased and not deceased_on:
            notes_parts.append(f"Fallecido: {format_date_or_text(defuncion_raw)}")
        reproductor_val = _norm(data["reproductor"])
        if reproductor_val in BOOL_TRUE:
            notes_parts.append("Reproductor: Sí")
        elif reproductor_val and reproductor_val not in EMPTY_PLACEHOLDERS and reproductor_val not in BOOL_FALSE:
            notes_parts.append(f"Reproductor: {data['reproductor'].strip()}")
        if data["proxima_vacuna"].strip() and _norm(data["proxima_vacuna"]) not in EMPTY_PLACEHOLDERS:
            notes_parts.append(f"Próxima vacuna (migración): {format_date_or_text(data['proxima_vacuna'])}")
        if data["ultima_visita"].strip() and _norm(data["ultima_visita"]) not in EMPTY_PLACEHOLDERS:
            notes_parts.append(f"Última visita (migración): {format_date_or_text(data['ultima_visita'])}")
        if data["fecha_alta"].strip() and _norm(data["fecha_alta"]) not in EMPTY_PLACEHOLDERS:
            notes_parts.append(f"Alta anterior: {format_date_or_text(data['fecha_alta'])}")
        if data["notas"].strip():
            notes_parts.append(data["notas"].strip())

        key = data["especie"].casefold()
        if key not in self.species:
            self.species[key] = Species(clinic=self.clinic, name=data["especie"])
            self.new["species"].append(self.species[key])
        species = self.species[key]

        breed = None
        breed_raw = "" if _norm(data["raza"]) in EMPTY_PLACEHOLDERS else data["raza"].strip()
        if breed_raw:
            bkey = (species.pk, breed_raw.casefold())
            if bkey not in self.breeds:
                self.breeds[bkey] = Breed(clinic=self.clinic, species=species, name=breed_raw)
                self.new["breeds"].append(self.breeds[bkey])
            breed = self.breeds[bkey]

        if not species.active or (breed and not breed.active):
            raise ValueError("Especie o raza inactiva.")

        self.records.add(record)
        self.pet_keys.add(pet_key)
        if is_deceased:
            self.deceased += 1
        self.new["pets"].append(
            Pet(
                clinic=self.clinic,
                owner=owner,
                species=species,
                breed=breed,
                record_number=data["ficha"],
                name=data["paciente"],
                sex=sex,
                birth_date=birth,
                coat_color=coat_color,
                neutered=neutered,
                deceased_on=deceased_on,
                notes="\n".join(notes_parts),
                active=pet_active,
            )
        )

    def summary(self):
        return {
            "owners": len(self.new["owners"]),
            "pets": len(self.new["pets"]),
            "reused": len(self.used) - len(self.new["owners"]),
            "deceased": self.deceased,
        }

    def write(self):
        if self.errors or not (self.new["owners"] or self.new["pets"]):
            raise ValidationError("No hay una carga válida para confirmar.")
        for key, model in MODELS.items():
            model.objects.bulk_create(self.new[key], batch_size=500)
        return {key: [str(item.pk) for item in group] for key, group in self.new.items()}
