import DateTimeField from "../components/DateTimeField"
import React, { useEffect, useId, useRef, useState } from "react"
import { useOutletContext } from "react-router-dom"
import { Plus, Trash2, Check, Clock3, Pencil, X } from "lucide-react"
import { localDay } from "../data/mockData"
import { weekdayOf, weekdays, roomKinds, validateWeeklyShifts } from "../data/shifts"

const slotOptions = [15, 20, 30, 45, 60]

function RoomForm({ room = {}, close, submit }) {
  const ref = useRef(null)
  const idPrefix = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError("")
    try {
      await submit({ ...room, ...values })
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
    className="panel m-auto w-[min(94vw,440px)] backdrop:bg-slate-900/30">
    <form className="grid gap-4 text-sm" onSubmit={handleSubmit}>
      <div className="flex items-center justify-between">
        <h2 id={idPrefix + "-title"} className="text-xl font-semibold">
          {room.id ? "Editar consultorio" : "Nuevo consultorio"}
        </h2>
        <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          onClick={() => ref.current.close()}><X size={18}/></button>
      </div>
      <div>
        <label htmlFor={idPrefix + "-name"} className="block font-medium">Nombre</label>
        <input id={idPrefix + "-name"} className="field" name="name" required maxLength={180}
          pattern=".*\S.*" defaultValue={room.name || ""}/>
      </div>
      <div>
        <label htmlFor={idPrefix + "-kind"} className="block font-medium">Tipo de sala</label>
        <select id={idPrefix + "-kind"} className="field" name="kind" defaultValue={room.kind || "consultation"}>
          {Object.entries(roomKinds).map(([value, label]) =>
            <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex justify-end gap-2 border-t pt-3">
        <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
        <button type="submit" disabled={busy} className="primary disabled:opacity-50">
          <Check size={16}/>{busy ? "Guardando…" : "Guardar consultorio"}
        </button>
      </div>
    </form>
  </dialog>
}

export default function ShiftsPage({
  vets, rooms, shifts, readOnly = false, saveShifts, saveRoom, archiveRoom,
}) {
  const { toggle } = useOutletContext()
  const [weekday, select] = useState(() => weekdayOf(localDay()) + 1)
  const [draft, setDraft] = useState(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState("")
  const [roomModal, setRoomModal] = useState(null)

  const rows = draft ?? shifts
  const validationError = readOnly ? "" : validateWeeklyShifts(rows, vets, rooms)
  const current = rows.filter(r => r.weekday === weekday)
  const vetById = new Map(vets.map(v => [v.id, v]))

  function change(next) {
    setSaved(false)
    setServerError("")
    setDraft(next)
  }

  function updateRow(target, key, value) {
    change(rows.map(r => r === target
      ? { ...r, [key]: key === "slot_minutes" ? Number(value) : value }
      : r))
  }

  function add(room, slots) {
    if (!vets.length) return
    const ordered = [...slots].sort((a, b) => a.start_local.localeCompare(b.start_local))
    const last = ordered.at(-1)
    const start_local = last && last.end_local < "19:00" ? last.end_local : "08:00"
    const end_local = start_local < "13:00" ? "13:00" : "19:00"
    const available = vets.filter(v => !current.some(r =>
      r.veterinarian_id === v.id && r.start_local < end_local && start_local < r.end_local))
    const chosen = available.find(v => v.id !== last?.veterinarian_id) ?? available[0] ?? vets[0]
    change([
      ...rows,
      {
        _key: crypto.randomUUID(),
        weekday,
        veterinarian_id: chosen.id,
        room_id: room.id,
        start_local,
        end_local,
        slot_minutes: last?.slot_minutes || 30,
      },
    ])
  }

  async function persistWeek() {
    setSaving(true)
    setServerError("")
    try {
      await saveShifts(rows)
      setDraft(null)
      setSaved(true)
    } catch (err) {
      setServerError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function removeRoom(room) {
    if (!window.confirm("¿Archivar " + room.name + "? Dejará de aparecer para nuevos horarios.")) return
    setServerError("")
    try {
      await archiveRoom(room.id)
      setDraft(prev => prev ? prev.filter(r => r.room_id !== room.id) : null)
    } catch (err) {
      setServerError(err.message)
    }
  }

  return <div className="mx-auto w-full max-w-6xl space-y-5 text-sm">
    <header className="flex flex-wrap items-center gap-3">
      {toggle}
      <h1 className="text-2xl font-semibold tracking-tight">Horarios y consultorios</h1>
      {!readOnly && <button type="button" className="primary ml-auto" onClick={() => setRoomModal({})}>
        <Plus size={16}/>Nuevo consultorio
      </button>}
    </header>
    <p className="text-slate-600">
      Los horarios se repiten cada semana y se guardan en la clínica. Podés asignar varias franjas al mismo profesional o consultorio.
    </p>
    {readOnly && <p className="rounded-lg border bg-slate-50 px-4 py-3 text-slate-700">
      Solo administración puede editar consultorios y horarios.
    </p>}
    {!vets.length && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
      Todavía no hay profesionales activos registrados en esta clínica.
    </p>}
    <div className="flex flex-wrap gap-1 rounded-lg bg-slate-50 p-1">
      {weekdays.map((name, i) => {
        const dayNumber = i + 1
        return <button key={name} type="button" aria-pressed={weekday === dayNumber}
          onClick={() => select(dayNumber)}
          className="flex-1 rounded-md px-3 py-2 font-medium text-slate-600 aria-pressed:bg-teal-700 aria-pressed:text-white">
          {name}
        </button>
      })}
    </div>
    {!rooms.length && <div className="rounded-lg border p-6 text-center text-slate-600">
      <p>Todavía no hay consultorios activos en esta sede.</p>
    </div>}
    {rooms.map(room => {
      const roomSlots = current.filter(r => r.room_id === room.id)
      const slots = readOnly
        ? [...roomSlots].sort((a, b) => a.start_local.localeCompare(b.start_local) || a.end_local.localeCompare(b.end_local))
        : roomSlots
      return <section key={room.id} className="overflow-hidden rounded-lg border">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{room.name}</h2>
            <span className="rounded-full border bg-white px-2.5 py-0.5 text-xs text-slate-600">
              {roomKinds[room.kind] || room.kind}
            </span>
          </div>
          {!readOnly && <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-label={"Editar " + room.name}
              className="rounded p-2 text-slate-600 hover:bg-slate-200"
              onClick={() => setRoomModal(room)}><Pencil size={15}/></button>
            <button type="button" aria-label={"Archivar " + room.name}
              className="rounded p-2 text-slate-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => removeRoom(room)}><Trash2 size={15}/></button>
            <button type="button" disabled={!vets.length}
              aria-label={"Agregar franja en " + room.name}
              className="secondary disabled:opacity-50"
              onClick={() => add(room, slots)}><Plus size={16}/>Agregar franja</button>
          </div>}
        </header>
        {!slots.length && <p className="p-5 text-slate-600">Sin atención este día.</p>}
        <div className="grid gap-px bg-slate-200 xl:grid-cols-2 [&>div:last-child:nth-child(odd)]:col-span-full">
          {slots.map(r => {
            const rowKey = r.id || r._key
            const durations = slotOptions.includes(Number(r.slot_minutes))
              ? slotOptions
              : [...slotOptions, Number(r.slot_minutes)].sort((a, b) => a - b)
            const vetInfo = vetById.get(r.veterinarian_id)
            if (readOnly) {
              return <div key={rowKey} className="flex flex-wrap items-center justify-between gap-2 bg-white p-4">
                <div>
                  <p className="font-medium text-slate-900">
                    {vetInfo?.full_name || r.veterinarian_name}
                  </p>
                  {(vetInfo?.specialty || r.veterinarian_specialty) && (
                    <p className="text-xs text-teal-700">{vetInfo?.specialty || r.veterinarian_specialty}</p>
                  )}
                  <p className="text-xs text-slate-600">Turnos cada {r.slot_minutes} min</p>
                </div>
                <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium tabular-nums text-teal-800">
                  {r.start_local < "13:00" ? "Mañana" : "Tarde"} · {r.start_local}–{r.end_local}
                </span>
              </div>
            }
            return <div key={rowKey} className="grid grid-cols-3 gap-3 bg-white p-4">
              <div className="col-span-3 flex items-center justify-between">
                <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium tabular-nums text-teal-800">
                  {r.start_local < "13:00" ? "Mañana" : "Tarde"} · {r.start_local}–{r.end_local}
                </span>
                <button type="button"
                  aria-label={"Eliminar franja de " + room.name + " a las " + r.start_local}
                  className="rounded p-2 text-slate-600 hover:bg-red-50 hover:text-red-700"
                  onClick={() => change(rows.filter(a => a !== r))}><Trash2 size={16}/></button>
              </div>
              <div className="col-span-3">
                <label htmlFor={"vet-" + rowKey} className="block font-medium">Profesional</label>
                <select id={"vet-" + rowKey} className="field" value={r.veterinarian_id}
                  onChange={e => updateRow(r, "veterinarian_id", e.target.value)}>
                  {vets.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.full_name}{v.specialty ? " · " + v.specialty : ""}
                    </option>
                  ))}
                </select>
                {vetInfo?.specialty && (
                  <p className="mt-1 text-xs text-teal-700">{vetInfo.specialty}</p>
                )}
              </div>
              <div>
                <label htmlFor={"start-" + rowKey} className="block font-medium">Desde</label>
                <DateTimeField id={"start-" + rowKey} className="field" type="time" value={r.start_local}
                  onChange={e => updateRow(r, "start_local", e.target.value)}/>
              </div>
              <div>
                <label htmlFor={"end-" + rowKey} className="block font-medium">Hasta</label>
                <DateTimeField id={"end-" + rowKey} className="field" type="time" value={r.end_local}
                  onChange={e => updateRow(r, "end_local", e.target.value)}/>
              </div>
              <div>
                <label htmlFor={"slot-" + rowKey} className="block font-medium">Turno</label>
                <select id={"slot-" + rowKey} className="field" value={r.slot_minutes}
                  onChange={e => updateRow(r, "slot_minutes", e.target.value)}>
                  {durations.map(min => <option key={min} value={min}>{min} min</option>)}
                </select>
              </div>
            </div>
          })}
        </div>
      </section>
    })}
    <div className="flex gap-2 rounded-lg bg-teal-50 p-4 text-teal-900">
      <Clock3 size={18} className="shrink-0"/>Para compartir una sala, asigná un profesional de 08:00 a 13:00 y otro de 13:00 a 18:00. Para un receso, dejá un intervalo libre.
    </div>
    {!readOnly && <footer className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t bg-white py-3">
      {serverError ? (
        <p role="alert" className="mr-auto text-red-700">{serverError}</p>
      ) : (
        <p role="status" className={"mr-auto " + (validationError ? "text-red-700" : "text-teal-800")}>
          {validationError || (draft ? "Cambios sin guardar" : saved ? "Horarios guardados" : "")}
        </p>
      )}
      {draft && <button type="button" className="secondary" disabled={saving}
        onClick={() => { setDraft(null); setServerError("") }}>Descartar</button>}
      <button type="button" disabled={!draft || !!validationError || saving}
        className="primary disabled:opacity-50"
        onClick={persistWeek}><Check size={16}/>{saving ? "Guardando…" : "Guardar semana"}</button>
    </footer>}
    {roomModal && <RoomForm room={roomModal} close={() => setRoomModal(null)} submit={saveRoom}/>}
  </div>
}
