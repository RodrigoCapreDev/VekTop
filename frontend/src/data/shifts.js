import { localDay, vets } from "./mockData.js"

export const weekdays = ["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"]
export const rooms = ["Consultorio 1", "Consultorio 2", "Ecografía"]
export const shiftKey = "vetline-weekly-shifts-v1"
export const weekdayOf = day => (new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7
export const minutes = time => Number(time.slice(0,2)) * 60 + Number(time.slice(3))
export const clock = value => [Math.floor(value/60), value%60].map(n => String(n).padStart(2,"0")).join(":")
export const overlaps = (a,b) => a.start < b.end && b.start < a.end

export function defaultShifts(items) {
  return weekdays.flatMap((_, weekday) => {
    const existing = items.filter(a => weekdayOf(a.day) === weekday)
    const rows = []
    vets.forEach((_, vet) => {
      const assigned = existing.filter(a => a.vet === vet)
      if (weekday !== 6 || assigned.length) {
        rows.push({ weekday, vet, room: rooms[vet], start:"08:00", end:"13:00" })
      }
      if (weekday < 5 || assigned.some(a => a.start >= "14:00")) {
        // Conservar las salas originales si la demo ya tenía turnos por la tarde.
        const swap = weekday < 5 && !existing.some(a => a.start >= "14:00")
        rows.push({ weekday, vet, room: rooms[swap ? [1,0,2][vet] : vet], start:"14:00", end:"19:00" })
      }
    })
    return rows
  })
}

export function shiftsOn(rows, day, vet) {
  return rows.filter(r => r.weekday === weekdayOf(day) && r.vet === vet)
    .sort((a,b) => a.start.localeCompare(b.start))
}

export function assignment(rows, appointment) {
  return shiftsOn(rows, appointment.day, appointment.vet)
    .find(r => r.start <= appointment.start && appointment.end <= r.end)
}

export function validateShifts(rows, items, today = localDay()) {
  for (const [index, row] of rows.entries()) {
    const day = weekdays[row.weekday]
    if (!row.start || !row.end || row.start >= row.end) return day + " · El fin debe ser posterior al inicio."
    const other = rows.slice(0,index).find(a => row.weekday === a.weekday && overlaps(a,row) &&
      (a.vet === row.vet || a.room === row.room))
    if (other) {
      const resource = row.vet === other.vet ? vets[row.vet].name : row.room
      return day + " · " + resource + " ya tiene asignada la franja " + other.start + "–" + other.end + "."
    }
  }
  const conflict = items.find(a => a.day >= today && !["cancelled","attended"].includes(a.status) &&
    assignment(rows,a)?.room !== a.room)
  if (conflict) return "Primero reprogramá el turno de " + conflict.pet + " del " +
    conflict.day.split("-").reverse().join("/") + " a las " + conflict.start + " en " + conflict.room + "."
  return ""
}

export const roomKinds = {
  consultation: "Consulta",
  surgery: "Cirugía",
  diagnostic: "Diagnóstico",
}

export function shiftsForDay(rows, day, vetId) {
  const isoDay = weekdayOf(day) + 1
  return rows
    .filter(r =>
      r.weekday === isoDay &&
      r.veterinarian_id === vetId &&
      (!r.valid_from || r.valid_from <= day) &&
      (!r.valid_to || r.valid_to >= day)
    )
    .sort((a, b) => a.start_local.localeCompare(b.start_local))
}

export function shiftAssignment(rows, vetId, day, start, end, roomId = null) {
  return shiftsForDay(rows, day, vetId).find(r =>
    r.start_local <= start &&
    end <= r.end_local &&
    (!roomId || r.room_id === roomId)
  )
}

export function validateWeeklyShifts(rows, vetList, roomList) {
  const vetNames = new Map(vetList.map(v => [v.id, v.full_name]))
  const roomNames = new Map(roomList.map(r => [r.id, r.name]))
  for (const [index, row] of rows.entries()) {
    const day = weekdays[row.weekday - 1] || "Día inválido"
    if (!row.veterinarian_id || !vetNames.has(row.veterinarian_id))
      return day + " · Seleccioná un profesional disponible."
    if (!row.room_id || !roomNames.has(row.room_id))
      return day + " · Seleccioná un consultorio disponible."
    if (!row.start_local || !row.end_local || row.start_local >= row.end_local)
      return day + " · El fin debe ser posterior al inicio."
    if (!Number.isInteger(Number(row.slot_minutes)) || Number(row.slot_minutes) < 1)
      return day + " · La duración del turno debe ser mayor a cero."
    const other = rows.slice(0, index).find(a =>
      row.weekday === a.weekday &&
      a.start_local < row.end_local &&
      row.start_local < a.end_local &&
      (a.veterinarian_id === row.veterinarian_id || a.room_id === row.room_id)
    )
    if (other) {
      const resource = row.veterinarian_id === other.veterinarian_id
        ? vetNames.get(row.veterinarian_id)
        : roomNames.get(row.room_id)
      return day + " · " + resource + " ya tiene asignada la franja " +
        other.start_local + "–" + other.end_local + "."
    }
  }
  return ""
}

export function bookingError(rows, items, a) {
  const slot = assignment(rows,a)
  if (!slot) return "El turno completo debe quedar dentro de una franja del profesional."
  if (slot.room !== a.room) return "El consultorio no coincide con el horario configurado."
  const conflict = items.find(b => b.id !== a.id && b.status !== "cancelled" && b.day === a.day &&
    (b.vet === a.vet || b.room === a.room || b.patientId === a.patientId) && overlaps(a,b))
  return conflict ? "El profesional, el paciente o el consultorio ya tienen un turno en ese horario." : ""
}
