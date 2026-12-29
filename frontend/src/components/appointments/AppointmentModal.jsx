import React, { useContext, useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { X, CalendarDays, Check, Clock3, DoorOpen, ArrowUpRight, NotebookPen, Stethoscope } from "lucide-react"
import { ShiftContext } from "../../data/ShiftContext"
import { assignment, bookingError, shiftsOn, minutes, clock } from "../../data/shifts"
import { states, vets, formatDay } from "../../data/mockData"

export default function AppointmentModal({ item, items, patients, patientId, reschedule, day, vet, close, submit }) {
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
  const details = item.id && !reschedule

  function create(e) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    fields.notes = fields.notes.trim()
    if (details) {
      if (item.status === "cancelled" && fields.status !== "cancelled") {
        const problem = bookingError(shifts, items, item)
        if (problem) return setError(problem)
      }
      return submit({ ...item, notes: fields.notes, status: fields.status })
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

  const [notes, setNotes] = useState(item.notes ?? "")
  const [status, setStatus] = useState(item.status)
  const patient = patients.find(p => p.id === (patientId || item.patientId))
  const [discard, setDiscard] = useState(false)
  const [formDirty, markDirty] = useState(false)
  const changed = formDirty || notes !== (item.notes ?? "") || status !== item.status

  function dismiss() {
    if (changed) setDiscard(true)
    else ref.current.close()
  }

  return <dialog ref={ref} aria-labelledby="appointment-title" onClose={close}
    onCancel={e => { e.preventDefault(); discard ? setDiscard(false) : dismiss() }}
    className="m-auto max-h-none w-[min(94vw,590px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
    <form onChange={e => {
        setError("")
        if (!["notes","status"].includes(e.target.name)) markDirty(true)
      }} onSubmit={create} className="flex max-h-[92dvh] flex-col text-sm">
      <header className="flex shrink-0 items-center gap-3 border-b px-4 py-4 sm:px-6">
        <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
          {details ? <Stethoscope size={23}/> : <CalendarDays size={23}/>}
        </div>
        <div className="min-w-0 flex-1">
          <h2 id="appointment-title" className="truncate text-xl font-semibold tracking-tight">
            {details ? item.pet : reschedule ? "Reprogramar turno" : "Nuevo turno"}
          </h2>
          <p className="truncate text-xs text-slate-600">
            {details ? item.species + " · Tutor: " + item.owner : patient ? patient.pet + " · " + patient.owner : "Seleccioná un paciente o registrá uno nuevo"}
          </p>
        </div>
        <button type="button" aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" onClick={dismiss}><X size={19}/></button>
      </header>
      <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
        {details ? <>
          <div className="space-y-3 rounded-xl border bg-slate-50 p-4">
            <p className="flex items-center gap-2 font-semibold"><CalendarDays size={17} className="text-teal-700"/>
              <span className="first-letter:uppercase">{formatDay(item.day)}</span>
            </p>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
              <span className="flex items-center gap-2 tabular-nums"><Clock3 size={15}/>{item.start}–{item.end} h</span>
              <span className="flex items-center gap-2"><DoorOpen size={15}/>{item.room}</span>
            </div>
            <p className="border-t pt-3 font-medium">{vets[item.vet].name}</p>
            <p className="break-words text-slate-600">{item.reason}</p>
          </div>
          <fieldset>
            <legend className="mb-2 font-semibold">Estado del turno</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(states).map(([value,[label,,badge]]) =>
                <label key={value} className={`flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-2 text-xs font-medium has-[:focus-visible]:outline-2 ${status === value ? badge + " border-current" : "bg-white text-slate-600 hover:bg-slate-50"}`}>
                  <input type="radio" className="sr-only" name="status" value={value} checked={status === value} onChange={() => setStatus(value)}/>
                  {status === value && <Check size={13}/>}{label}
                </label>)}
            </div>
          </fieldset>
        </> : <>
          {!patientId && <div className="grid gap-3">
            <div className="flex justify-between font-medium">Paciente y tutor
              <button type="button" className="text-teal-700" onClick={() => setQuick(!quick)}>{quick ? "Elegir existente" : "+ Alta rápida"}</button>
            </div>
            {quick ? <div className="grid gap-3 sm:grid-cols-3">
              <label>Tutor<input required name="owner" className="field" /></label>
              <label>Paciente<input required name="pet" className="field" /></label>
              <label>Especie<select className="field" name="species"><option>Perro</option><option>Gato</option></select></label>
            </div> : <select aria-label="Paciente" name="patient" className="field">
              {patients.map(a => <option value={a.id} key={a.id}>{a.pet} · {a.owner}</option>)}
            </select>}
          </div>}
          <div className="grid grid-cols-2 gap-3 rounded-xl border bg-slate-50 p-4">
            <label className="col-span-2 font-medium">Profesional<select className="field" name="vet" value={professional} onChange={e => choose(+e.target.value)}>
              {vets.map((v,i) => <option value={i} key={i}>{v.name}</option>)}
            </select></label>
            <label className="min-w-0">Fecha<input className="field" required type="date" name="day" value={date} onChange={e => setDate(e.target.value)}/></label>
            <label className="min-w-0">Horario<input className="field" required name="start" type="time" value={start} onChange={e => setStart(e.target.value)}/></label>
            <div className="col-span-2 text-xs" aria-live="polite">
              <p className={slot ? "font-medium text-teal-800" : "text-amber-900"}>
                {slot ? slot.room + " · " + start + "–" + end : "Fuera del horario de atención"}
              </p>
              {!slot && shiftsOn(shifts,date,professional).map(r => <p key={r.start}>{r.start}–{r.end} · {r.room}</p>)}
            </div>
          </div>
          <label className="block font-medium">Motivo de consulta<input required className="field" name="reason" defaultValue={item.reason}/></label>
        </>}
        <div>
          <label htmlFor="appointment-notes" className="flex items-center gap-2 font-semibold"><NotebookPen size={16} className="text-teal-700"/>Notas internas del turno</label>
          <textarea id="appointment-notes" name="notes" rows={3} value={notes} onChange={e => setNotes(e.target.value)}
            className="field mt-2 min-h-20 resize-y rounded-lg" placeholder="Ej. El tutor va a traer los estudios anteriores."/>
          <p className="mt-1.5 text-xs text-slate-600">Solo para el equipo. No aparecen en la confirmación del tutor.</p>
        </div>
        {details ? <div className="flex flex-wrap gap-4 text-xs font-medium text-teal-700">
          <Link target="_blank" rel="noreferrer" className="flex items-center gap-1" to={"/demo/pacientes/" + item.patientId}>Ficha de demostración <ArrowUpRight size={14}/></Link>
          <Link target="_blank" rel="noreferrer" className="flex items-center gap-1" to={"/confirmar/" + item.id}>Enlace del tutor <ArrowUpRight size={14}/></Link>
        </div> : <label className="flex items-center gap-2"><input type="checkbox" name="reminder" defaultChecked={reschedule ? !!item.reminder : true}/>Recordatorio 24 h antes (simulado)</label>}
      </div>
      <footer className="shrink-0 border-t bg-white px-4 py-3 sm:px-6">
        {error && <p role="alert" className="mb-2 text-red-700">{error}</p>}
        {discard ? <>
          <p role="alert" className="mb-2 font-medium">¿Descartar los cambios sin guardar?</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="secondary" onClick={() => setDiscard(false)}>Seguir editando</button>
            <button type="button" className="secondary text-red-700" onClick={() => ref.current.close()}>Descartar</button>
          </div>
        </> : <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="secondary" onClick={dismiss}>Cerrar</button>
          <button className="primary"><Check size={16}/>{reschedule ? "Reprogramar" : details ? "Guardar cambios" : "Confirmar turno"}</button>
        </div>}
      </footer>
    </form>
  </dialog>
}
