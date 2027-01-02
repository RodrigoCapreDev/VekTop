import re
from datetime import datetime

DECEASED_NOTE_RE = re.compile(
    r"^\s*fallecid[oa]\s*:\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2})\s*$",
    re.IGNORECASE,
)


def parse_deceased_date(raw):
    text = str(raw or "").strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%Y/%m/%d", "%d/%m/%y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def extract_deceased_from_notes(notes):
    """Return (parsed_date, cleaned_notes) if notes contain a 'Fallecido: <date>' line."""
    lines = str(notes or "").splitlines()
    found_date = None
    kept = []
    for line in lines:
        match = DECEASED_NOTE_RE.match(line)
        if match and found_date is None:
            parsed = parse_deceased_date(match.group(1))
            if parsed:
                found_date = parsed
                continue
        kept.append(line)
    if found_date is None:
        return None, str(notes or "")
    return found_date, "\n".join(kept).strip()


def backfill_deceased_pets(pet_model, *, clinic_id=None, dry_run=False):
    qs = pet_model.objects.filter(deceased_on__isnull=True, notes__icontains="fallecid")
    if clinic_id:
        qs = qs.filter(clinic_id=clinic_id)

    updated = []
    for pet in qs.iterator(chunk_size=500):
        parsed_date, cleaned_notes = extract_deceased_from_notes(pet.notes)
        if not parsed_date:
            continue
        pet.deceased_on = parsed_date
        pet.active = False
        pet.notes = cleaned_notes
        updated.append(pet)

    if updated and not dry_run:
        pet_model.objects.bulk_update(
            updated, ["deceased_on", "active", "notes"], batch_size=500
        )
    return len(updated)
