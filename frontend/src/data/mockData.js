export const clinic = {
  name: "Veterinaria San Roque", slug: "san-roque",
  address: "Av. Santa Fe 4100, Palermo, CABA",
  hours: ["Lunes a viernes de 8 a 19 h", "Sábados de 9 a 13 h"],
}

export const vets = [
  { name: "Dra. Valeria Gómez", area: "Clínica médica", room: "Consultorio 1" },
  { name: "Dr. Tomás Alarcón", area: "Cirugía", room: "Consultorio 2" },
  { name: "Dra. Sofía Roldán", area: "Diagnóstico", room: "Ecografía" },
]

export const states = {
  pending: ["Pendiente", "border-l-amber-400", "bg-amber-100 text-amber-900"],
  confirmed: ["Confirmado", "border-l-emerald-500", "bg-emerald-100 text-emerald-800"],
  waiting: ["En espera", "border-l-sky-500", "bg-sky-100 text-sky-800"],
  attended: ["Atendido", "border-l-slate-400", "bg-slate-100 text-slate-600"],
  cancelled: ["Cancelado", "border-l-red-400", "bg-red-100 text-red-800"],
}

export const localDay = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Argentina/Buenos_Aires",
}).format(new Date())

export function shift(day, count) {
  const date = new Date(day + "T12:00:00Z")
  date.setUTCDate(date.getUTCDate() + count)
  return date.toISOString().slice(0, 10)
}

export function formatDay(day, short = false) {
  return new Date(day + "T12:00:00Z").toLocaleDateString("es-AR", {
    timeZone: "UTC", weekday: short ? "short" : "long", day: "numeric",
    month: short ? "short" : "long", year: short ? undefined : "numeric",
  })
}

export const initial = [
  ["mora", 0, "08:00", "08:45", "attended", "Mora", "Gato", "Lucía Fernández", "Vacunación triple felina"],
  ["bono", 2, "08:30", "09:00", "attended", "Bono", "Perro", "Diego Salvatierra", "Ecografía abdominal"],
  ["rocco", 0, "09:15", "09:45", "waiting", "Rocco", "Perro", "Martín Pereyra", "Control postoperatorio"],
  ["toby", 1, "09:00", "10:00", "confirmed", "Toby", "Perro", "Carolina Benítez", "Limpieza dental y extracción"],
  ["nala", 2, "09:30", "10:00", "cancelled", "Nala", "Gato", "Federico Quiroga", "Chequeo cardiológico"],
  ["simon", 0, "10:00", "10:30", "confirmed", "Simón", "Perro", "Paula Giménez", "Consulta dermatológica"],
  ["kira", 1, "10:30", "11:00", "pending", "Kira", "Gato", "Esteban Morales", "Retiro de puntos"],
  ["demo", 0, "11:00", "11:30", "pending", "Lola", "Perro", "Gabriela Sosa", "Desparasitación y control"],
  ["olivia", 2, "11:15", "12:00", "confirmed", "Olivia", "Gato", "Nicolás Ibáñez", "Radiografía de tórax"],
  ["homero", 1, "12:00", "12:45", "confirmed", "Homero", "Perro", "Julieta Navarro", "Sutura superficial"],
].map(([id, vet, start, end, status, pet, species, owner, reason]) =>
  ({ id, vet, start, end, status, pet, species, owner, reason, day: localDay() }))

export const pets = initial.map(({ pet, species, owner }) => ({ pet, species, owner }))
