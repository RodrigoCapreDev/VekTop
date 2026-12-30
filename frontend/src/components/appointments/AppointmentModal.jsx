import DateTimeField from "../DateTimeField"
import SearchPicker from "../SearchPicker"
import React, { useEffect, useId, useRef, useState } from "react"
import { Link } from "react-router-dom"
import {
  X, CalendarDays, CalendarSync, Check, Clock3, DoorOpen,
  ArrowUpRight, NotebookPen, Stethoscope,
} from "lucide-react"
import { shiftsForDay, shiftAssignment, minutes, clock } from "../../data/shifts"
import { appointmentTransitions } from "../../data/appointments"
import { states, formatDay } from "../../data/mockData"

const durations = [15, 20, 30, 45, 60, 90, 120]

export default function AppointmentModal({
  item = {},
  vets = [],
  shifts = [],
  patients = [],
  patientId,
  reschedule: initialReschedule = false,
  canEditSchedule = true,
  day,
  vetId,
  close,
  submit,
}) {
  const idPrefix = useId()
  const ref = useRef(null)
  const [reschedule, setReschedule] = useState(initialReschedule)
  const details = Boolean(item.id) && !reschedule

  const defaultVetId = item.vetId || vetId || vets[0]?.id || ""
  const [professional, choose] = useState(defaultVetId)
  const [date, setDate] = useState(item.day || day)
  const [start, setStart] = useState(item.start || "09:00")
  const initialDuration = item.start && item.end ? Math.max(15, minutes(item.end) - minutes(item.start)) : 30
  const [duration, setDuration] = useState(initialDuration)
  const end = start ? clock(minutes(start) + Number(duration)) : ""

  const dayShifts = shiftsForDay(shifts, date, professional)
  const slot = start && end && shiftAssignment(shifts, professional, date, start, end)

  const [chosen, setChosen] = useState("")
  const [quick, setQuick] = useState(false)
  const [notes, setNotes] = useState(item.notes ?? "")
  const [status, setStatus] = useState(item.status || "pending")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [formDirty, markDirty] = useState(false)

  useEffect(() => {
    ref.current.showModal()
  }, [])

  const selectedPatient = patients.find(p => p.id === (patientId || item.patientId))
  const allowedStatuses = item.status ? (appointmentTransitions[item.status] || [item.status]) : ["pending"]
  const changed = formDirty || notes !== (item.notes ?? "") || status !== (item.status || "pending") || reschedule !== initialReschedule
  const durationOptions = durations.includes(Number(duration))
    ? durations
    : [...durations, Number(duration)].sort((a, b) => a - b)

  function dismiss() {
    if (changed) setDiscard(true)
    else ref.current.close()
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    const trimmedNotes = (fields.notes || "").trim()
    setError("")
    setBusy(true)

    try {
      if (details) {
        await submit({
          id: item.id,
          patch: { status, internal_notes: trimmedNotes },
        })
        ref.current.close()
        return
      }

      if (!professional) {
        setError("Seleccioná un profesional.")
        return
      }
      if (!slot) {
        setError("El turno completo debe quedar dentro de una franja del profesional.")
        return
      }

      if (reschedule && item.id) {
        await submit({
          id: item.id,
          patch: {
            veterinarian_id: professional,
            room_id: slot.room_id,
            day: date,
            start_local: start,
            end_local: end,
            reason: (fields.reason || item.reason || "").trim(),
            internal_notes: trimmedNotes,
          },
        })
        ref.current.close()
        return
      }

      const reason = (fields.reason || "").trim()
      if (!reason) {
        setError("Completá el motivo de consulta.")
        return
      }

      const body = {
        veterinarian_id: professional,
        room_id: slot.room_id,
        day: date,
        start_local: start,
        end_local: end,
        reason,
        internal_notes: trimmedNotes,
      }

      if (patientId) {
        body.pet_id = patientId
      } else if (quick) {
        const petName = (fields.pet || "").trim()
        const ownerName = (fields.owner || "").trim()
        const phone = (fields.phone || "").trim()
        if (!petName || !ownerName || !phone) {
          setError("Completá cliente, teléfono y mascota para el alta rápida.")
          return
        }
        body.quick_pet = {
          name: petName,
          species: fields.species || "Perro",
          owner: { full_name: ownerName, phone },
        }
      } else {
        if (!fields.patient) {
          setError("Seleccioná un paciente o usá Alta rápida.")
          return
        }
        body.pet_id = fields.patient
      }

      await submit({ create: body })
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      onCancel={e => { e.preventDefault(); discard ? setDiscard(false) : dismiss() }}
      className="m-auto max-h-none w-[min(94vw,590px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <form onChange={e => {
        setError("")
        if (!["notes", "status"].includes(e.target.name)) markDirty(true)
      }} onSubmit={handleSubmit} className="flex max-h-[92dvh] flex-col text-sm">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-4 sm:px-6">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            {details ? <Stethoscope size={23}/> : <CalendarDays size={23}/>}
          </div>
          <div className="min-w-0 flex-1">
            <h2 id={idPrefix + "-title"} className="truncate text-xl font-semibold tracking-tight">
              {details ? item.pet : reschedule ? "Reprogramar turno" : "Nuevo turno"}
            </h2>
            <p className="truncate text-xs text-slate-600">
              {details
                ? item.species + " · Cliente: " + item.owner
                : selectedPatient
                  ? selectedPatient.pet + " · " + selectedPatient.owner
                  : "Seleccioná un paciente o registrá un alta rápida"}
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" onClick={dismiss}>
            <X size={19}/>
          </button>
        </header>

        <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
          {details ? <>
            <div className="space-y-3 rounded-xl border bg-slate-50 p-4">
              <p className="flex items-center gap-2 font-semibold">
                <CalendarDays size={17} className="text-teal-700"/>
                <span className="first-letter:uppercase">{formatDay(item.day)}</span>
              </p>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
                <span className="flex items-center gap-2 tabular-nums"><Clock3 size={15}/>{item.start}–{item.end} h</span>
                <span className="flex items-center gap-2"><DoorOpen size={15}/>{item.room}</span>
              </div>
              <div className="border-t pt-3">
                <p className="font-medium text-slate-900">{item.vetName}</p>
                {item.vetSpecialty && <p className="text-xs text-teal-700">{item.vetSpecialty}</p>}
              </div>
              <p className="break-words text-slate-600">{item.reason}</p>
              {canEditSchedule && !["attended", "cancelled"].includes(item.status) && (
                <button type="button" className="secondary" onClick={() => setReschedule(true)}>
                  <CalendarSync size={15}/>Reprogramar horario
                </button>
              )}
            </div>
            <fieldset>
              <legend className="mb-2 font-semibold">Estado del turno</legend>
              <div className="flex flex-wrap gap-2">
                {Object.entries(states).map(([value, [label, , badge]]) => {
                  const allowed = allowedStatuses.includes(value)
                  return (
                    <label key={value} className={`flex items-center gap-1 rounded-full border px-2.5 py-2 text-xs font-medium has-[:focus-visible]:outline-2 ${
                      status === value
                        ? badge + " border-current"
                        : allowed
                          ? "cursor-pointer bg-white text-slate-600 hover:bg-slate-50"
                          : "cursor-not-allowed bg-slate-50 text-slate-400 opacity-60"
                    }`}>
                      <input type="radio" className="sr-only" name="status" value={value}
                        disabled={!allowed} checked={status === value} onChange={() => setStatus(value)}/>
                      {status === value && <Check size={13}/>}{label}
                    </label>
                  )
                })}
              </div>
            </fieldset>
          </> : <>
            {!patientId && !reschedule && <div className="grid gap-3">
              <div className="flex items-center justify-between font-medium">
                <span>Paciente y cliente</span>
                <button type="button" className="text-teal-700 hover:underline"
                  onClick={() => setQuick(!quick)}>
                  {quick ? "Elegir existente" : "+ Alta rápida"}
                </button>
              </div>
              {quick ? <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={idPrefix + "-owner"} className="block font-medium">Cliente</label>
                  <input id={idPrefix + "-owner"} required name="owner" className="field" pattern=".*\S.*"/>
                </div>
                <div>
                  <label htmlFor={idPrefix + "-phone"} className="block font-medium">Teléfono</label>
                  <input id={idPrefix + "-phone"} required name="phone" type="tel" className="field" pattern=".*[0-9].*"/>
                </div>
                <div>
                  <label htmlFor={idPrefix + "-pet"} className="block font-medium">Paciente</label>
                  <input id={idPrefix + "-pet"} required name="pet" className="field" pattern=".*\S.*"/>
                </div>
                <div>
                  <label htmlFor={idPrefix + "-species"} className="block font-medium">Especie</label>
                  <select id={idPrefix + "-species"} className="field" name="species">
                    <option>Perro</option>
                    <option>Gato</option>
                  </select>
                </div>
              </div> : <div>
                {patients.length ? (
                  <SearchPicker requireQuery label="Paciente" name="patient" value={chosen}
                    placeholder="Mascota, cliente, teléfono o ficha"
                    onChange={id => { setChosen(id); markDirty(true); setError("") }}
                    options={patients.map(p => ({
                      id: p.id, title: p.pet + " · " + p.owner,
                      detail: [p.species, p.record, p.phone].filter(Boolean).join(" · "),
                    }))}/>
                ) : (
                  <p className="rounded-lg border bg-amber-50 p-3 text-xs text-amber-900">
                    Todavía no hay pacientes registrados. Usá <strong>+ Alta rápida</strong> para crear el cliente y la mascota junto con el turno.
                  </p>
                )}
              </div>}
            </div>}
            <div className="grid grid-cols-2 gap-3 rounded-xl sm:grid-cols-3 border bg-slate-50 p-4">
              <div className="col-span-full">
                <label htmlFor={idPrefix + "-vet"} className="block font-medium">Profesional</label>
                <select id={idPrefix + "-vet"} className="field" name="vet" value={professional}
                  onChange={e => choose(e.target.value)}>
                  {vets.map(v => (
                    <option value={v.id} key={v.id}>
                      {v.full_name}{v.specialty ? " · " + v.specialty : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-full sm:col-span-1">
                <label htmlFor={idPrefix + "-day"} className="block font-medium">Fecha</label>
                <DateTimeField id={idPrefix + "-day"} className="field" required type="date" name="day"
                  value={date} onChange={e => setDate(e.target.value)}/>
              </div>
              <div>
                <label htmlFor={idPrefix + "-start"} className="block font-medium">Inicio</label>
                <DateTimeField id={idPrefix + "-start"} className="field" required name="start" type="time"
                  value={start} onChange={e => setStart(e.target.value)}/>
              </div>
              <div>
                <label htmlFor={idPrefix + "-dur"} className="block font-medium">Duración</label>
                <select id={idPrefix + "-dur"} className="field" value={duration}
                  onChange={e => setDuration(Number(e.target.value))}>
                  {durationOptions.map(min => <option key={min} value={min}>{min} min</option>)}
                </select>
              </div>
              <div className="col-span-full text-xs" aria-live="polite">
                <p className={slot ? "font-medium text-teal-800" : "text-amber-900"}>
                  {slot
                    ? slot.room_name + " · " + start + "–" + end
                    : "Fuera del horario de atención configurado"}
                </p>
                {!slot && dayShifts.map(r => (
                  <p key={r.id} className="text-slate-600">{r.start_local}–{r.end_local} · {r.room_name}</p>
                ))}
                {!slot && !dayShifts.length && (
                  <p className="text-slate-600">Este profesional no tiene franjas cargadas ese día.</p>
                )}
              </div>
            </div>
            <div>
              <label htmlFor={idPrefix + "-reason"} className="block font-medium">Motivo de consulta</label>
              <input id={idPrefix + "-reason"} required className="field" name="reason"
                pattern=".*\S.*" defaultValue={item.reason || ""}/>
            </div>
          </>}

          <div>
            <label htmlFor={idPrefix + "-notes"} className="flex items-center gap-2 font-semibold">
              <NotebookPen size={16} className="text-teal-700"/>Notas internas del turno
            </label>
            <textarea id={idPrefix + "-notes"} name="notes" rows={3} value={notes}
              onChange={e => setNotes(e.target.value)}
              className="field mt-2 min-h-20 resize-y rounded-lg"
              placeholder="Ej. El cliente va a traer los estudios anteriores."/>
            <p className="mt-1.5 text-xs text-slate-600">Solo para el equipo clínico y recepción.</p>
          </div>

          {details && <div className="flex flex-wrap gap-4 text-xs font-medium text-teal-700">
            <Link className="flex items-center gap-1 hover:underline" to={"/pacientes/" + item.patientId}>
              Ver ficha del paciente <ArrowUpRight size={14}/>
            </Link>
            {item.ownerId && <Link className="flex items-center gap-1 hover:underline" to={"/clientes/" + item.ownerId}>
              Ver ficha del cliente <ArrowUpRight size={14}/>
            </Link>}
            {item.surgeryId && <Link className="flex items-center gap-1 hover:underline" to="/quirofano">
              Ver en Quirófano <ArrowUpRight size={14}/>
            </Link>}
          </div>}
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
            <button type="submit" disabled={busy} className="primary disabled:opacity-50">
              <Check size={16}/>{busy ? "Guardando…" : reschedule ? "Reprogramar" : details ? "Guardar cambios" : "Confirmar turno"}
            </button>
          </div>}
        </footer>
      </form>
    </dialog>
  )
}
