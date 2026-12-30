import { initial, localDay, shift } from "./mockData"

const details = {
  rocco: ["Bulldog francés", 5, 12.5], kira: ["Común europeo", 3, 3.8],
  olivia: ["Persa", 6, 4.6], simon: ["Golden retriever", 7, 31], toby: ["Caniche", 9, 6.4],
}
const today = localDay()

export function newProfile({patientId, pet, owner, species}, patients) {
  return { id: patientId, pet, owner, species, record: "HC-" + (1084 + patients.length), visits: [] }
}

export const patientFixtures = [
  { id: "milo", pet: "Milo", owner: "Lucía Fernández", species: "Perro", breed: "Mestizo",
    birth: shift(today, -1500), weight: 18, sex: "Macho", alert: "Sensible a la penicilina",
    notes: "Carácter tranquilo en consulta. Sensible a la penicilina. Alimentación con balanceado adulto dos veces al día.",
    visits: [
      {day: shift(today,-76), reason: "Control general y vacunación", vet: 0, text: "Refuerzo antirrábico anual. Peso estable de 18 kg."},
      {day: shift(today,-210), reason: "Control dermatológico", vet: 1, text: "Prurito leve en zona ventral. Se registró seguimiento."},
      {day: shift(today,-345), reason: "Desparasitación interna", vet: 0, text: "Control preventivo trimestral."},
    ] },
  { id: "luna", pet: "Luna", owner: "Martín Gómez", species: "Gato", breed: "Siamés", birth: shift(today,-800), weight: 4.2, sex: "Hembra" },
  ...initial.map(({id, pet, owner, species}) => {
    const [breed, years, weight] = details[id] || []
    return { id, pet, owner, species, breed, birth: years && shift(today,-365*years-10), weight }
  }),
  { id: "nina", pet: "Nina", owner: "Lucía Fernández", species: "Gato", breed: "Mestizo", birth: shift(today,-400), weight: 3.1, sex: "Hembra" },
].map((p,i) => {
  const number = p.owner === "Lucía Fernández" ? 0 : i
  return { visits: [], ...p, record: "HC-" + (1084+i), phone: "+54 9 11 5550 " + (1100+number),
    email: number ? "cliente" + number + "@example.com" : "lucia.fernandez@example.com" }
})

export function summary(patient, items) {
  const entries = items.filter(a => a.patientId === patient.id)
  const visits = [...patient.visits, ...entries.filter(a => a.status === "attended")]
    .sort((a,b) => b.day.localeCompare(a.day))
  const upcoming = entries.filter(a => ["waiting","confirmed","pending"].includes(a.status) && a.day >= localDay())
    .sort((a,b) => (a.day+a.start).localeCompare(b.day+b.start))
  return { visits, upcoming }
}

export function ageWeight(p) {
  let age
  if (p.birth) {
    const date = localDay()
    const years = Number(date.slice(0,4)) - Number(p.birth.slice(0,4)) - Number(date.slice(5) < p.birth.slice(5))
    age = years === 0 ? "Menos de un año" : years === 1 ? "1 año" : years + " años"
  }
  return [age, p.weight && Number(p.weight).toLocaleString("es-AR") + " kg"].filter(Boolean).join(" · ") || "Sin datos"
}

export const shortDate = date => date.split("-").reverse().join("/")
