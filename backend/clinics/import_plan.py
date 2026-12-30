from datetime import datetime
from uuid import uuid5
from zoneinfo import ZoneInfo

from django.core.exceptions import ValidationError as Invalid
from django.core.validators import validate_email
from django.utils.timezone import now
from rest_framework.exceptions import ValidationError

from patients.models import Breed, Owner, Pet, Species
from .import_file import FIELDS


SEX = {"": "unknown", "sin dato": "unknown", "macho": "male", "hembra": "female",
       "male": "male", "female": "female", "unknown": "unknown"}
MODELS = {"owners": Owner, "species": Species, "breeds": Breed, "pets": Pet}


def birth_date(value, today):
    if not value:
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y"):
        try:
            result = datetime.strptime(value, fmt).date()
        except ValueError:
            continue
        if result <= today:
            return result
        break
    raise ValueError("Revisá el nacimiento. Usá DD/MM/AAAA y una fecha que no sea futura.")


def identity(owner):
    return (owner.full_name, owner.phone, owner.email, owner.document)


def digits(value):
    return "".join(c for c in value if c.isdigit())


class ImportPlan:
    def __init__(self, clinic, rows, mapping, lock=False):
        self.clinic = clinic
        self.today = now().astimezone(ZoneInfo(clinic.timezone)).date()
        self.new = {key: [] for key in MODELS}
        self.errors = []
        self.sample = []
        self.used = {}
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
        self.pet_keys.update((pk, name.casefold()) for pk, name in existing(Pet).values_list("owner_id", "name"))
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
        yield ("contact", owner.full_name.casefold(), digits(owner.phone))

    def add(self, data):
        if any(len(v) > (254 if k == "email" else 180) for k, v in data.items()):
            raise ValueError("Hay un valor demasiado largo.")
        if not data["id_tutor"] or not data["tutor"] or not digits(data["telefono"]):
            raise ValueError("Falta ID, nombre o teléfono válido del tutor.")
        if data["email"]:
            try:
                validate_email(data["email"])
            except Invalid:
                raise ValueError("El correo del tutor es inválido.")
        pk = uuid5(self.clinic.pk, "import-owner:" + data["id_tutor"])
        owner = Owner(pk=pk, clinic=self.clinic, full_name=data["tutor"], phone=data["telefono"],
                      email=data["email"].lower(), document=data["documento"])
        if pk in self.owners:
            previous = self.owners[pk]
            if not previous.active or identity(previous) != identity(owner):
                raise ValueError("El ID de tutor tiene datos distintos o está archivado.")
            owner = previous
        elif any(key in self.contacts for key in self.keys(owner)):
            raise ValueError("Posible tutor duplicado por documento, correo o nombre y teléfono. Revisá su ID.")
        else:
            self.index(owner)
            self.new["owners"].append(owner)
        self.used[pk] = owner
        if not any(data[k] for k in FIELDS[5:]):
            return
        if not all(data[k] for k in ("ficha", "paciente", "especie")):
            raise ValueError("Falta ficha, nombre del paciente o especie.")
        record = data["ficha"].casefold()
        if record in self.records:
            raise ValueError("Ficha repetida en el archivo o ya registrada en la clínica.")
        pet_key = (pk, data["paciente"].casefold())
        if pet_key in self.pet_keys:
            raise ValueError("Ya hay un paciente con ese nombre para el mismo tutor.")
        sex = SEX.get(data["sexo"].casefold())
        if not sex:
            raise ValueError("Sexo no reconocido. Usá macho, hembra o dejalo vacío.")
        birth = birth_date(data["nacimiento"], self.today)
        key = data["especie"].casefold()
        if key not in self.species:
            self.species[key] = Species(clinic=self.clinic, name=data["especie"])
            self.new["species"].append(self.species[key])
        species = self.species[key]
        breed = None
        if data["raza"]:
            key = (species.pk, data["raza"].casefold())
            if key not in self.breeds:
                self.breeds[key] = Breed(clinic=self.clinic, species=species, name=data["raza"])
                self.new["breeds"].append(self.breeds[key])
            breed = self.breeds[key]
        if not species.active or (breed and not breed.active):
            raise ValueError("Especie o raza inactiva.")
        self.records.add(record)
        self.pet_keys.add(pet_key)
        self.new["pets"].append(Pet(clinic=self.clinic, owner=owner, species=species, breed=breed,
                                    record_number=data["ficha"], name=data["paciente"], sex=sex, birth_date=birth))

    def summary(self):
        return {"owners": len(self.new["owners"]), "pets": len(self.new["pets"]),
                "reused": len(self.used) - len(self.new["owners"])}

    def write(self):
        if self.errors or not (self.new["owners"] or self.new["pets"]):
            raise ValidationError("No hay una carga válida para confirmar.")
        for key, model in MODELS.items():
            model.objects.bulk_create(self.new[key], batch_size=500)
        return {key: [str(item.pk) for item in group] for key, group in self.new.items()}
