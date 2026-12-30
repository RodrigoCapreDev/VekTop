export const appointmentTransitions = {
  pending: ["pending", "confirmed", "waiting", "cancelled"],
  confirmed: ["confirmed", "waiting", "cancelled"],
  waiting: ["waiting", "attended", "cancelled"],
  attended: ["attended"],
  cancelled: ["cancelled"],
}

export function normalizeAppointment(row) {
  return {
    id: row.id,
    patientId: row.pet_id,
    pet: row.pet_name,
    species: row.species,
    record: row.record_number,
    ownerId: row.owner_id,
    owner: row.owner_name,
    ownerPhone: row.owner_phone,
    vetId: row.veterinarian_id,
    vetName: row.veterinarian_name,
    vetSpecialty: row.veterinarian_specialty || "",
    roomId: row.room_id,
    room: row.room_name,
    roomKind: row.room_kind,
    day: row.day,
    start: row.start_local,
    end: row.end_local,
    status: row.status,
    isOverbooking: Boolean(row.is_overbooking),
    waitingSince: row.waiting_since || null,
    petAlert: row.pet_alert || "",
    encounterId: row.encounter_id || null,
    encounterStatus: row.encounter_status || null,
    reason: row.reason,
    notes: row.internal_notes || "",
    surgeryId: row.surgery_id,
  }
}
