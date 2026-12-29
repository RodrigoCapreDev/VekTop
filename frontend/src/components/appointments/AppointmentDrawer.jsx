import React, { useContext, useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { X } from "lucide-react"
import { ShiftContext } from "../../data/ShiftContext"
import { assignment, bookingError, shiftsOn, minutes, clock } from "../../data/shifts"
import { states, vets } from "../../data/mockData"

export default function AppointmentDrawer({ item, items, patients, patientId, reschedule, day, vet, close, submit }) {
  const shifts = useContext(ShiftContext)
  const [professional, choose] = useState(vet)
  const [date, setDate] = useState(day)
  const [start, setStart] = useState(item.start || "11:30")
  const duration = reschedule ? minutes(item.end) - minutes(item.start) : 30
  const end = start ? clock(minutes(start) + duration) : ""
  const slot = start && assignment(shifts, { vet: professional, day: date, start, end })
  const ref = useRef(null)
  const [quick, setQuick] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])
  const changingStatus = item.id && !reschedule

  function create(e) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    if (changingStatus) {
      if (item.status === "cancelled" && fields.status !== "cancelled") {
        const problem = bookingError(shifts, items, item)
        if (problem) return setError(problem)
      }
      return submit({ ...item, status: fields.status })
    }
    const selected = patients.find(p => p.id === (patientId || fields.patient))
    const { pet, owner, species } = quick ? fields : selected
    if (!pet.trim() || !owner.trim() || !fields.reason.trim()) return setError("Completá los datos del turno.")
    const booking = { ...fields, id: item.id || crypto.randomUUID(), patientId: quick ? crypto.randomUUID() : selected.id,
      pet, owner, species, vet: professional, room: slot?.room, end, status: "pending" }
    const problem = bookingError(shifts, items, booking)
    if (problem) return setError(problem)
    submit(booking)
  }

  return <dialog ref={ref} aria-label="Turno" onClose={close}
    className="ml-auto h-dvh max-h-none w-full max-w-md bg-white p-6 text-slate-900 backdrop:bg-slate-900/25">
    <form onChange={() => setError("")} onSubmit={create} className="grid gap-5 text-sm">
      <div className="flex items-center justify-between border-b pb-4">
        <h2 className="text-xl font-semibold">{reschedule ? "Reprogramar turno" : item.id ? item.pet : "Nuevo turno"}</h2>
        <button type="button" aria-label="Cerrar" onClick={close}><X size={20}/></button>
      </div>
      {changingStatus ? <>
        <p>{item.owner} · {item.reason}</p>
        <p>{vets[item.vet].name} · {item.room} · {item.start}–{item.end}</p>
        <label>Estado<select name="status" className="field" defaultValue={item.status}>
          {Object.entries(states).map(([key,[label]]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <Link className="text-teal-700" to={"/pacientes/" + item.patientId}>Ver perfil de {item.pet}</Link>
        <Link className="text-teal-700" to={"/confirmar/" + item.id}>Ver enlace del tutor</Link>
      </> : <>
        {patientId ? <p>{patients.find(p => p.id === patientId).pet} · {patients.find(p => p.id === patientId).owner}</p> : <>
        <div className="flex justify-between">Tutor y paciente
          <button type="button" className="text-teal-700" onClick={() => setQuick(!quick)}>{quick ? "Elegir existente" : "+ Alta rápida"}</button>
        </div>
        {quick ? <>
          <label>Tutor<input required name="owner" className="field" /></label>
          <label>Paciente<input required name="pet" className="field" /></label>
          <label>Especie<select className="field" name="species"><option>Perro</option><option>Gato</option></select></label>
        </> : <select aria-label="Paciente" name="patient" className="field">
          {patients.map(a => <option value={a.id} key={a.id}>{a.pet} · {a.owner}</option>)}
        </select>}
        </>}
        <label>Profesional<select className="field" name="vet" value={professional} onChange={e => choose(+e.target.value)}>
          {vets.map((v,i) => <option value={i} key={i}>{v.name}</option>)}
        </select></label>
        <label>Fecha<input className="field" required type="date" name="day" value={date} onChange={e => setDate(e.target.value)}/></label>
        <label>Horario<input className="field" required name="start" type="time" value={start} onChange={e => setStart(e.target.value)}/></label>
        <section className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600" aria-live="polite">
          <p className="mb-2 font-semibold text-slate-900">{slot ? slot.room + " · " + start + "–" + end : "Fuera del horario de atención"}</p>
          {shiftsOn(shifts,date,professional).map(r => <p key={r.start}>{r.start}–{r.end} · {r.room}</p>)}
          {!shiftsOn(shifts,date,professional).length && <p>Sin atención para ese día.</p>}
        </section>
        <label>Motivo de consulta<input required className="field" name="reason" defaultValue={item.reason}/></label>
        <label><input type="checkbox" name="reminder" defaultChecked={reschedule ? !!item.reminder : true}/> Recordatorio 24 h antes (simulado)</label>
      </>}
      <p className="text-xs text-slate-600">Demo local. Usá datos ficticios.</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className="secondary" onClick={close}>Cancelar</button>
        <button className="primary">{reschedule ? "Reprogramar" : item.id ? "Guardar cambios" : "Confirmar turno"}</button></div>
    </form>
  </dialog>
}
