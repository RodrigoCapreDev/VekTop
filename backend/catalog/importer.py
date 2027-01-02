import json
import re
import unicodedata
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from django.utils.timezone import now
from rest_framework.exceptions import ValidationError

from .models import Item

CATALOG_FIELDS = (
    "codigo",
    "nombre",
    "rubro",
    "tipo",
    "unidad",
    "precio",
    "porcentaje",
    "aplica_sobre",
)

CENT = Decimal("0.01")


def _norm(value):
    text = unicodedata.normalize("NFD", str(value or "").strip().lower())
    return "".join(ch for ch in text if unicodedata.category(ch) != "Mn")


CATEGORY_ALIASES = {
    "consultation": "consultation",
    "consulta": "consultation",
    "consultas": "consultation",
    "clinica": "consultation",
    "atencion": "consultation",
    "procedure": "procedure",
    "maniobra": "procedure",
    "maniobras": "procedure",
    "practica": "procedure",
    "practicas": "procedure",
    "procedimiento": "procedure",
    "procedimientos": "procedure",
    "curacion": "procedure",
    "curaciones": "procedure",
    "surgery": "surgery",
    "cirugia": "surgery",
    "cirugias": "surgery",
    "quirofano": "surgery",
    "laboratory": "laboratory",
    "laboratorio": "laboratory",
    "laboratorios": "laboratory",
    "analisis": "laboratory",
    "estudio": "laboratory",
    "estudios": "laboratory",
    "diagnostico": "laboratory",
    "imagenes": "laboratory",
    "vaccine": "vaccine",
    "vacuna": "vaccine",
    "vacunas": "vaccine",
    "vacunacion": "vaccine",
    "inmunizacion": "vaccine",
    "medical_supply": "medical_supply",
    "insumo": "medical_supply",
    "insumos": "medical_supply",
    "insumo medico": "medical_supply",
    "insumos medicos": "medical_supply",
    "descartable": "medical_supply",
    "descartables": "medical_supply",
    "pharmacy": "pharmacy",
    "farmacia": "pharmacy",
    "medicamento": "pharmacy",
    "medicamentos": "pharmacy",
    "farmaco": "pharmacy",
    "farmacos": "pharmacy",
    "drogueria": "pharmacy",
    "medicina": "pharmacy",
    "food": "food",
    "alimento": "food",
    "alimentos": "food",
    "balanceado": "food",
    "balanceados": "food",
    "nutricion": "food",
    "pet_shop": "pet_shop",
    "pet shop": "pet_shop",
    "petshop": "pet_shop",
    "accesorio": "pet_shop",
    "accesorios": "pet_shop",
    "higiene": "pet_shop",
    "estetica": "pet_shop",
    "discount": "discount",
    "descuento": "discount",
    "descuentos": "discount",
    "bonificacion": "discount",
    "other": "other",
    "otro": "other",
    "otros": "other",
    "general": "other",
}

KIND_ALIASES = {
    "service": "service",
    "servicio": "service",
    "servicios": "service",
    "prestacion": "service",
    "prestaciones": "service",
    "supply": "supply",
    "insumo": "supply",
    "insumos": "supply",
    "product": "product",
    "producto": "product",
    "productos": "product",
    "mercaderia": "product",
    "discount": "discount",
    "descuento": "discount",
    "descuentos": "discount",
}

SCOPE_ALIASES = {
    "": "",
    "toda la venta": "",
    "todos": "",
    "total": "",
    "service": "service",
    "servicio": "service",
    "servicios": "service",
    "solo servicios": "service",
    "supply": "supply",
    "insumo": "supply",
    "insumos": "supply",
    "solo insumos": "supply",
    "product": "product",
    "producto": "product",
    "productos": "product",
    "solo productos": "product",
}


def next_item_code(clinic, category, reserved_codes=None):
    prefix = Item.CATEGORY_CODE_PREFIX.get(category, "ITEM")
    used = set(reserved_codes or ())
    if not used:
        used = {
            c.upper()
            for c in Item.objects.filter(clinic=clinic).values_list("code", flat=True)
        }
    pattern = re.compile(rf"^{re.escape(prefix)}-(\d+)$")
    highest = 0
    for code in used:
        match = pattern.match(code)
        if match:
            highest = max(highest, int(match.group(1)))
    seq = highest + 1
    while True:
        candidate = f"{prefix}-{seq:03d}"
        if candidate not in used:
            return candidate
        seq += 1


def parse_money(raw, *, allow_blank=True):
    text = str(raw or "").strip()
    if not text or _norm(text) in ("-", "s/p", "sin precio", "consultar", "n/a"):
        if allow_blank:
            return Decimal("0.00")
        raise ValueError("Falta el precio.")
    cleaned = re.sub(r"(?i)ars|u\$s|usd|\$|\s", "", text)
    if not cleaned:
        return Decimal("0.00")
    if "," in cleaned and "." in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            # 14.500,50 -> 14500.50
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            # 14,500.50 -> 14500.50
            cleaned = cleaned.replace(",", "")
    elif "," in cleaned:
        parts = cleaned.split(",")
        if len(parts) == 2 and len(parts[1]) in (1, 2):
            cleaned = parts[0] + "." + parts[1]
        elif all(len(p) == 3 for p in parts[1:]):
            cleaned = "".join(parts)
        else:
            cleaned = cleaned.replace(",", ".")
    elif "." in cleaned:
        parts = cleaned.split(".")
        if len(parts) > 2 and all(len(p) == 3 for p in parts[1:]):
            cleaned = "".join(parts)
        elif len(parts) == 2 and len(parts[1]) == 3 and len(parts[0]) >= 1:
            # Common Argentine thousands separator like 14.500
            cleaned = parts[0] + parts[1]
    try:
        amount = Decimal(cleaned).quantize(CENT, rounding=ROUND_HALF_UP)
    except InvalidOperation as exc:
        raise ValueError(f"Precio inválido: {raw!r}.") from exc
    if amount < Decimal("0.00"):
        raise ValueError("El precio no puede ser negativo.")
    return amount


def parse_percent(raw):
    text = str(raw or "").strip().replace("%", "").strip()
    if not text:
        return None
    cleaned = text.replace(",", ".")
    try:
        pct = Decimal(cleaned).quantize(CENT, rounding=ROUND_HALF_UP)
    except InvalidOperation as exc:
        raise ValueError(f"Porcentaje inválido: {raw!r}.") from exc
    if pct <= Decimal("0.00") or pct > Decimal("100.00"):
        raise ValueError("El porcentaje debe estar entre 0,01 y 100.")
    return pct


def read_catalog_mapping(raw, headers):
    try:
        mapping = json.loads(raw)
    except (TypeError, ValueError):
        raise ValidationError("Revisá la asignación de columnas del catálogo.")
    if not isinstance(mapping, dict) or any(
        k not in CATALOG_FIELDS or v not in headers for k, v in mapping.items()
    ):
        raise ValidationError("Hay columnas que no están en el archivo.")
    if len(set(mapping.values())) != len(mapping):
        raise ValidationError("Usá cada columna una sola vez.")
    if "nombre" not in mapping:
        raise ValidationError("Asigná al menos la columna de Nombre / Descripción.")
    return mapping


class CatalogImportPlan:
    def __init__(
        self,
        clinic,
        rows,
        mapping,
        *,
        default_category="",
        update_existing=False,
        lock=False,
    ):
        self.clinic = clinic
        self.default_category = CATEGORY_ALIASES.get(_norm(default_category), "") if default_category else ""
        if default_category and not self.default_category:
            raise ValidationError("Rubro por defecto inválido.")
        self.update_existing = bool(update_existing)
        self.new_items = []
        self.updated_items = []
        self.unchanged = 0
        self.errors = []
        self.sample = []

        qs = Item.objects.filter(clinic=clinic)
        if lock:
            qs = qs.select_for_update()
        existing_list = list(qs)
        self.by_code = {it.code.upper(): it for it in existing_list}
        self.by_name = {it.name.casefold(): it for it in existing_list}
        self.reserved_codes = set(self.by_code.keys())
        self.seen_codes = set()
        self.seen_names = set()

        for number, raw in rows:
            data = {k: raw.get(mapping.get(k), "") for k in CATALOG_FIELDS}
            try:
                preview_row = self.add(data, mapping)
            except ValueError as exc:
                self.errors.append({"row": number, "message": str(exc)})
            else:
                if len(self.sample) < 12:
                    self.sample.append({"row": number, **preview_row})

    def _resolve_category_and_kind(self, data):
        raw_cat = data["rubro"].strip()
        raw_kind = data["tipo"].strip()
        category = None
        if raw_cat:
            category = CATEGORY_ALIASES.get(_norm(raw_cat))
            if not category:
                raise ValueError(
                    f"Rubro no reconocido ({raw_cat}). Usá Consultas, Maniobras, Cirugías, "
                    "Laboratorio, Vacunas, Insumos médicos, Farmacia, Alimentos, Pet shop, Descuentos u Otros."
                )
        kind = None
        if raw_kind:
            kind = KIND_ALIASES.get(_norm(raw_kind))
            if not kind:
                raise ValueError(f"Tipo no reconocido ({raw_kind}). Usá Servicio, Insumo, Producto o Descuento.")

        if category is None:
            if self.default_category:
                category = self.default_category
            elif kind:
                category = Item.KIND_DEFAULT_CATEGORY[kind]
            else:
                category = "pharmacy"

        if kind is None:
            kind = Item.CATEGORY_TO_KIND.get(category, "product")
        if kind == "discount":
            category = "discount"
        elif category == "discount":
            kind = "discount"
        return category, kind

    def add(self, data, mapping):
        name = " ".join(data["nombre"].split())
        if not name:
            raise ValueError("Falta el nombre o descripción del ítem.")
        if len(name) > 180:
            raise ValueError("El nombre supera los 180 caracteres.")

        category, kind = self._resolve_category_and_kind(data)
        raw_code = data["codigo"].strip().upper()
        if len(raw_code) > 180:
            raise ValueError("El código supera los 180 caracteres.")

        unit = data["unidad"].strip() or Item.CATEGORY_DEFAULT_UNIT.get(category, "unidad")
        if len(unit) > 180:
            raise ValueError("La unidad supera los 180 caracteres.")

        price = parse_money(data["precio"], allow_blank=True)
        percent = parse_percent(data["porcentaje"]) if kind == "discount" else None
        raw_scope = _norm(data["aplica_sobre"])
        if kind == "discount":
            if raw_scope not in SCOPE_ALIASES:
                raise ValueError("Alcance de descuento inválido. Usá Toda la venta, Servicios, Insumos o Productos.")
            applies_to_kind = SCOPE_ALIASES[raw_scope]
            if percent is None and price <= Decimal("0.00"):
                raise ValueError("El descuento necesita un porcentaje (1 a 100) o un monto fijo mayor a cero.")
            if percent is not None:
                price = Decimal("0.00")
            unit = "descuento"
        else:
            applies_to_kind = ""

        # Locate existing item by code (preferred) or exact name (when no code column mapped)
        existing = None
        if raw_code:
            if raw_code in self.seen_codes:
                raise ValueError(f"Código repetido en el archivo ({raw_code}).")
            existing = self.by_code.get(raw_code)
        else:
            if name.casefold() in self.seen_names:
                raise ValueError(f"Ítem repetido en el archivo ({name}).")
            existing = self.by_name.get(name.casefold())

        if existing:
            if not self.update_existing:
                if raw_code:
                    raise ValueError(
                        f"El código {raw_code} ya existe en el catálogo. Activá «Actualizar existentes» para modificar precios."
                    )
                raise ValueError(
                    f"Ya existe «{name}» en el catálogo. Activá «Actualizar existentes» para actualizar su precio."
                )
            code = existing.code
            self.seen_codes.add(code.upper())
            self.seen_names.add(name.casefold())

            changed = False
            if existing.current_price != price:
                existing.current_price = price
                changed = True
            if existing.name != name:
                existing.name = name
                changed = True
            if "rubro" in mapping or self.default_category:
                if existing.category != category:
                    existing.category = category
                    changed = True
            if "tipo" in mapping or "rubro" in mapping or self.default_category:
                if existing.kind != kind:
                    existing.kind = kind
                    changed = True
            if "unidad" in mapping and data["unidad"].strip() and existing.unit != unit:
                existing.unit = unit
                changed = True
            if kind == "discount":
                if existing.discount_percent != percent:
                    existing.discount_percent = percent
                    changed = True
                if existing.applies_to_kind != applies_to_kind:
                    existing.applies_to_kind = applies_to_kind
                    changed = True
            if not existing.active:
                existing.active = True
                changed = True

            if changed:
                self.updated_items.append(existing)
                action = "actualizar"
            else:
                self.unchanged += 1
                action = "sin_cambios"
            return {
                "action": action,
                "codigo": code,
                "nombre": existing.name,
                "rubro": existing.category,
                "tipo": existing.kind,
                "unidad": existing.unit,
                "precio": f"{existing.current_price:.2f}",
            }

        code = raw_code or next_item_code(self.clinic, category, self.reserved_codes)
        self.reserved_codes.add(code.upper())
        self.seen_codes.add(code.upper())
        self.seen_names.add(name.casefold())

        item = Item(
            clinic=self.clinic,
            code=code,
            name=name,
            kind=kind,
            category=category,
            unit=unit,
            current_price=price,
            discount_percent=percent,
            applies_to_kind=applies_to_kind,
            active=True,
        )
        self.new_items.append(item)
        self.by_code[code.upper()] = item
        self.by_name[name.casefold()] = item
        return {
            "action": "crear",
            "codigo": code,
            "nombre": name,
            "rubro": category,
            "tipo": kind,
            "unidad": unit,
            "precio": f"{price:.2f}",
        }

    def summary(self):
        return {
            "created": len(self.new_items),
            "updated": len(self.updated_items),
            "unchanged": self.unchanged,
        }

    def write(self):
        if self.errors or not (self.new_items or self.updated_items):
            raise ValidationError("No hay cambios válidos de catálogo para confirmar.")
        if self.new_items:
            Item.objects.bulk_create(self.new_items, batch_size=500)
        if self.updated_items:
            stamp = now()
            for item in self.updated_items:
                item.updated_at = stamp
            Item.objects.bulk_update(
                self.updated_items,
                [
                    "name",
                    "kind",
                    "category",
                    "unit",
                    "current_price",
                    "discount_percent",
                    "applies_to_kind",
                    "active",
                    "updated_at",
                ],
                batch_size=500,
            )
        return {"items": [str(item.pk) for item in self.new_items]}
