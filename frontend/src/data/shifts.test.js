import { test } from "node:test"
import assert from "node:assert/strict"
import { assignment, bookingError, validateShifts } from "./shifts.js"

const day = "2027-01-04"
const first = { weekday: 0, vet: 0, room: "Consultorio 1", start: "08:00", end: "13:00" }
const second = { ...first, vet: 1, start: "13:00", end: "18:00" }
const rows = [first, second]
const visit = { ...second, day, id: "a", pet: "Luna", end: "13:30", patientId: "luna", status: "confirmed" }

test("Dos profesionales pueden compartir la sala sin solapar horarios", () => {
  assert.equal(validateShifts(rows, []), "")
  assert.equal(bookingError(rows, [], visit), "")
  assert.equal(assignment(rows, {...visit, vet: 0, start:"12:30", end:"13:00"}), first)
  assert.equal(assignment(rows, {...visit, vet: 0, start:"12:45"}), undefined)
  assert.equal(assignment(rows, {...visit, day:"2027-01-05"}), undefined)
})

test("Rechaza solapamientos de sala o profesional y rangos invertidos", () => {
  assert.match(validateShifts([first,{...second,start:"12:59"}],[]), /Consultorio 1/)
  assert.match(validateShifts([first,{...first,room:"Consultorio 2"}],[]), /Gómez/)
  assert.match(validateShifts([{...first,end:"08:00"}],[]), /posterior/)
})

test("Una reserva protege su horario y su sala hasta su cancelación", () => {
  assert.match(validateShifts([first],[visit],day), /Luna/)
  assert.match(validateShifts([first,{...second,room:"Consultorio 2"}],[visit],day), /Luna/)
  assert.equal(validateShifts([first],[{...visit,status:"cancelled"}],day), "")
  assert.match(bookingError(rows,[visit],{...visit,id:"b",patientId:"otro"}), /turno/)
  assert.equal(bookingError(rows,[visit],visit), "")
})
