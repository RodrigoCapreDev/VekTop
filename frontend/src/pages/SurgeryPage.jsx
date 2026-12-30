import React, { useEffect, useId, useRef, useState } from "react"
import { Link, useOutletContext } from "react-router-dom"
import {
  Activity, ArrowUpRight, CalendarDays, Check, CheckCircle2, Clock3,
  DoorOpen, MessageCircle, Play, Plus, ShieldCheck, Stethoscope, Trash2,
  TriangleAlert, X,
} from "lucide-react"
import { formatDay, localDay } from "../data/mockData"
import { clock, minutes, shiftAssignment, shiftsForDay } from "../data/shifts"

const surgeryStates = {
  planned: ["Planificada", "bg-amber-100 text-amber-900"],
  in_progress: ["En curso", "bg-sky-100 text-sky-900"],
  completed: ["Finalizada", "bg-emerald-100 text-emerald-800"],
  cancelled: ["Cancelada", "bg-red-100 text-red-800"],
}

const preopStates = {
  pending: ["Prequirúrgico pendiente", "bg-amber-100 text-amber-900"],
  fit: ["Prequirúrgico apto", "bg-emerald-100 text-emerald-800"],
  unfit: ["Prequirúrgico no apto", "bg-red-100 text-red-800"],
}

const durations = [30, 45, 60, 90, 120, 180]

function SurgeryTypesDialog({ types, onCreate, onArchive, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])

  async function submit(e) {
    e.preventDefault()
    const form = e.currentTarget
    const values = Object.fromEntries(new FormData(form))
    setBusy(true)
    setError("")
    try {
      await onCreate({ code: values.code.trim(), name: values.name.trim() })
      form.reset()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function archive(item) {
    if (!window.confirm("¿Archivar el procedimiento " + item.name + "?")) return
    setError("")
    try {
      await onArchive(item.id)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="panel m-auto w-[min(94vw,520px)] backdrop:bg-slate-900/35">
      <div className="space-y-4 text-sm">
        <div className="flex items-center justify-between">
          <h2 id={idPrefix + "-title"} className="text-xl font-semibold">Tipos de cirugía</h2>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>
        <form onSubmit={submit} className="grid gap-3 rounded-lg border bg-slate-50 p-4 sm:grid-cols-[120px_1fr_auto] sm:items-end">
          <div>
            <label htmlFor={idPrefix + "-code"} className="block text-xs font-medium">Código</label>
            <input id={idPrefix + "-code"} name="code" required maxLength={40} placeholder="EST"
              pattern=".*\S.*" className="field uppercase"/>
          </div>
          <div>
            <label htmlFor={idPrefix + "-name"} className="block text-xs font-medium">Procedimiento</label>
            <input id={idPrefix + "-name"} name="name" required maxLength={180} placeholder="Esterilización"
              pattern=".*\S.*" className="field"/>
          </div>
          <button type="submit" disabled={busy} className="primary disabled:opacity-50">
            <Plus size={15}/>{busy ? "Agregando…" : "Agregar"}
          </button>
        </form>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="max-h-64 divide-y overflow-y-auto rounded-lg border">
          {!types.length && <p className="p-4 text-slate-600">Todavía no hay tipos de cirugía cargados.</p>}
          {types.map(t => (
            <div key={t.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
              <div>
                <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">{t.code}</span>
                <span className="font-medium">{t.name}</span>
              </div>
              <button type="button" aria-label={"Archivar " + t.name}
                className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                onClick={() => archive(t)}><Trash2 size={15}/></button>
            </div>
          ))}
        </div>
      </div>
    </dialog>
  )
}

function PreOpDialog({ surgery, account, vets, onSubmit, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])

  async function submit(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setError("")
    try {
      const body = {
        result: values.result,
        findings: values.findings.trim(),
      }
      if (account.role === "admin" && values.veterinarian_id) {
        body.veterinarian_id = values.veterinarian_id
      }
      await onSubmit(surgery.id, body)
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="panel m-auto w-[min(94vw,540px)] backdrop:bg-slate-900/35">
      <form onSubmit={submit} className="space-y-4 text-sm">
        <div className="flex items-center justify-between">
          <div>
            <h2 id={idPrefix + "-title"} className="text-xl font-semibold">Evaluación prequirúrgica</h2>
            <p className="text-xs text-slate-600">{surgery.pet_name} · {surgery.surgery_type_name}</p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>

        {account.role === "admin" && (
          <div>
            <label htmlFor={idPrefix + "-eval"} className="block font-medium">Profesional evaluador</label>
            <select id={idPrefix + "-eval"} name="veterinarian_id" required className="field"
              defaultValue={surgery.veterinarian_id}>
              {vets.map(v => (
                <option key={v.id} value={v.id}>
                  {v.full_name}{v.specialty ? " · " + v.specialty : ""}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor={idPrefix + "-result"} className="block font-medium">Resultado</label>
          <select id={idPrefix + "-result"} name="result" required className="field" defaultValue="fit">
            <option value="fit">Apto para cirugía</option>
            <option value="pending">Pendiente de estudios</option>
            <option value="unfit">No apto</option>
          </select>
        </div>

        <div>
          <label htmlFor={idPrefix + "-findings"} className="block font-medium">Hallazgos y estudios</label>
          <textarea id={idPrefix + "-findings"} name="findings" required rows={3}
            className="field min-h-24 resize-y"
            placeholder="Ej. Hemograma, perfil bioquímico y electrocardiograma dentro de parámetros normales."/>
        </div>

        {!!surgery.preops.length && (
          <div className="space-y-2 rounded-lg border bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-600">Evaluaciones previas ({surgery.preops.length})</p>
            {surgery.preops.map(p => (
              <div key={p.id} className="border-t pt-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{p.veterinarian_name}</span>
                  <span className={"rounded-full px-2 py-0.5 font-medium " + preopStates[p.result][1]}>
                    {preopStates[p.result][0]}
                  </span>
                </div>
                <p className="mt-1 text-slate-600">{p.findings}</p>
              </div>
            ))}
          </div>
        )}

        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={busy} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Guardando…" : "Registrar evaluación"}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function NewSurgeryDialog({ patients, surgeryTypes, vets, rooms, shifts, onSubmit, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  const [vetId, setVetId] = useState(vets[0]?.id || "")
  const [roomId, setRoomId] = useState(rooms[0]?.id || "")
  const [day, setDay] = useState(localDay)
  const [start, setStart] = useState("09:00")
  const [duration, setDuration] = useState(60)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])

  const end = start ? clock(minutes(start) + Number(duration)) : ""
  const surgeryShifts = shifts.filter(s => s.room_kind === "surgery")
  const dayShifts = shiftsForDay(surgeryShifts, day, vetId).filter(s => !roomId || s.room_id === roomId)
  const slot = start && end && shiftAssignment(surgeryShifts, vetId, day, start, end, roomId)
  const ready = Boolean(patients.length && surgeryTypes.length && vets.length && rooms.length)

  async function submit(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    setError("")
    if (!slot) {
      setError("El horario debe quedar dentro de una franja asignada al cirujano en ese quirófano.")
      return
    }
    setBusy(true)
    try {
      await onSubmit({
        pet_id: values.pet_id,
        surgery_type_id: values.surgery_type_id,
        veterinarian_id: vetId,
        room_id: roomId,
        day,
        start_local: start,
        end_local: end,
        instructions: (values.instructions || "").trim(),
      })
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="panel m-auto w-[min(94vw,580px)] backdrop:bg-slate-900/35">
      <form onSubmit={submit} className="space-y-4 text-sm">
        <div className="flex items-center justify-between">
          <h2 id={idPrefix + "-title"} className="text-xl font-semibold">Programar cirugía</h2>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>

        {!rooms.length && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            No hay salas de tipo <strong>Cirugía</strong> configuradas. Creá un quirófano y asignale horarios en{" "}
            <Link to="/horarios" className="font-semibold underline">Horarios y consultorios</Link>.
          </p>
        )}
        {!surgeryTypes.length && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Cargá al menos un <strong>tipo de cirugía</strong> antes de programar.
          </p>
        )}
        {!patients.length && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Registrá primero el paciente en <Link to="/pacientes" className="font-semibold underline">Pacientes</Link>.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={idPrefix + "-pet"} className="block font-medium">Paciente</label>
            <select id={idPrefix + "-pet"} name="pet_id" required className="field" disabled={!patients.length}>
              {patients.map(p => <option key={p.id} value={p.id}>{p.pet} · {p.owner}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={idPrefix + "-type"} className="block font-medium">Procedimiento</label>
            <select id={idPrefix + "-type"} name="surgery_type_id" required className="field" disabled={!surgeryTypes.length}>
              {surgeryTypes.map(t => <option key={t.id} value={t.id}>{t.name} ({t.code})</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 rounded-xl border bg-slate-50 p-4">
          <div className="col-span-3 sm:col-span-2">
            <label htmlFor={idPrefix + "-vet"} className="block font-medium">Cirujano</label>
            <select id={idPrefix + "-vet"} className="field" value={vetId} onChange={e => setVetId(e.target.value)}>
              {vets.map(v => (
                <option key={v.id} value={v.id}>
                  {v.full_name}{v.specialty ? " · " + v.specialty : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="col-span-3 sm:col-span-1">
            <label htmlFor={idPrefix + "-room"} className="block font-medium">Quirófano</label>
            <select id={idPrefix + "-room"} className="field" value={roomId} onChange={e => setRoomId(e.target.value)}
              disabled={!rooms.length}>
              {rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <div className="col-span-3 sm:col-span-1">
            <label htmlFor={idPrefix + "-day"} className="block font-medium">Fecha</label>
            <input id={idPrefix + "-day"} className="field" required type="date" value={day}
              onChange={e => setDay(e.target.value)}/>
          </div>
          <div>
            <label htmlFor={idPrefix + "-start"} className="block font-medium">Inicio</label>
            <input id={idPrefix + "-start"} className="field" required type="time" value={start}
              onChange={e => setStart(e.target.value)}/>
          </div>
          <div>
            <label htmlFor={idPrefix + "-dur"} className="block font-medium">Duración</label>
            <select id={idPrefix + "-dur"} className="field" value={duration}
              onChange={e => setDuration(Number(e.target.value))}>
              {durations.map(min => <option key={min} value={min}>{min} min</option>)}
            </select>
          </div>
          <div className="col-span-3 text-xs" aria-live="polite">
            <p className={slot ? "font-medium text-teal-800" : "text-amber-900"}>
              {slot ? slot.room_name + " · " + start + "–" + end : "Sin franja de quirófano configurada para ese horario"}
            </p>
            {!slot && dayShifts.map(s => (
              <p key={s.id} className="text-slate-600">{s.start_local}–{s.end_local} · {s.room_name}</p>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor={idPrefix + "-inst"} className="block font-medium">Indicaciones preoperatorias</label>
          <textarea id={idPrefix + "-inst"} name="instructions" rows={2} className="field resize-y"
            placeholder="Ej. Ayuno sólido de 12 h y líquido de 4 h. Traer análisis prequirúrgicos."/>
        </div>

        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={!ready || busy} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Programando…" : "Programar cirugía"}
          </button>
        </div>
      </form>
    </dialog>
  )
}

export default function SurgeryPage({
  account,
  surgeries,
  surgeryTypes,
  patients,
  vets,
  rooms,
  shifts,
  createSurgery,
  updateSurgery,
  addPreOp,
  createSurgeryType,
  archiveSurgeryType,
}) {
  const { toggle, mine } = useOutletContext()
  const isAdmin = account.role === "admin"
  const canSchedule = !mine
  const canEvaluate = isAdmin || mine

  const [filter, setFilter] = useState("all")
  const [creating, setCreating] = useState(false)
  const [manageTypes, setManageTypes] = useState(false)
  const [evaluating, setEvaluating] = useState(null)
  const [actionError, setActionError] = useState("")
  const [busyId, setBusyId] = useState(null)

  const visible = surgeries.filter(s => filter === "all" || s.status === filter)

  const metrics = [
    ["Planificadas", surgeries.filter(s => s.status === "planned").length, "bg-amber-400"],
    ["Aptas para iniciar", surgeries.filter(s => s.status === "planned" && s.latest_preop?.result === "fit" && s.confirmed_at).length, "bg-teal-700"],
    ["En curso", surgeries.filter(s => s.status === "in_progress").length, "bg-sky-500"],
    ["Finalizadas", surgeries.filter(s => s.status === "completed").length, "bg-emerald-500"],
  ]

  async function runUpdate(surgery, patch, confirmMessage) {
    if (confirmMessage && !window.confirm(confirmMessage)) return
    setActionError("")
    setBusyId(surgery.id)
    try {
      await updateSurgery(surgery.id, patch)
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 text-sm">
      <header className="flex flex-wrap items-center gap-3">
        {toggle}
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Quirófano</h1>
          <p className="text-xs text-slate-600">Programación quirúrgica, evaluaciones prequirúrgicas y seguimiento en sala</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          {isAdmin && (
            <button type="button" className="secondary" onClick={() => setManageTypes(true)}>
              <Activity size={16}/>Tipos de cirugía
            </button>
          )}
          {canSchedule && (
            <button type="button" className="primary" onClick={() => setCreating(true)}>
              <Plus size={16}/>Programar cirugía
            </button>
          )}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {metrics.map(([title, count, color]) => (
          <div key={title} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs text-slate-600">
            <span className={"size-2 rounded-full " + color}/>{title}
            <strong className="ml-auto text-lg text-slate-900">{count}</strong>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap rounded-md bg-slate-100 p-1">
          {[
            ["all", "Todas"],
            ["planned", "Planificadas"],
            ["in_progress", "En curso"],
            ["completed", "Finalizadas"],
            ["cancelled", "Canceladas"],
          ].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key}
              className="rounded px-3 py-1 text-sm aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
              onClick={() => setFilter(key)}>{label}</button>
          ))}
        </div>
        {!rooms.length && (
          <p className="text-xs text-amber-900 sm:ml-auto">
            Sin quirófano activo · <Link to="/horarios" className="font-semibold underline">Crear sala de tipo Cirugía</Link>
          </p>
        )}
      </div>

      {actionError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">{actionError}</p>}

      {!visible.length ? (
        <div className="rounded-xl border bg-slate-50 p-8 text-center text-slate-600">
          <p>No hay cirugías registradas con este filtro.</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {visible.map(s => {
            const [statusLabel, statusBadge] = surgeryStates[s.status]
            const preop = s.latest_preop
            const canActOnThis = isAdmin || account.role === "receptionist" || account.veterinarian_id === s.veterinarian_id
            const isBusy = busyId === s.id
            return (
              <article key={s.id} className="space-y-4 rounded-xl border bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">{s.surgery_type_code}</span>
                      <h2 className="text-lg font-semibold text-slate-900">{s.surgery_type_name}</h2>
                      <span className={"rounded-full px-2.5 py-0.5 text-xs font-medium " + statusBadge}>{statusLabel}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
                      <span className="flex items-center gap-1.5 font-medium text-slate-800 first-letter:uppercase">
                        <CalendarDays size={14} className="text-teal-700"/>{formatDay(s.day)}
                      </span>
                      <span className="flex items-center gap-1.5 tabular-nums">
                        <Clock3 size={14}/>{s.start_local}–{s.end_local} h
                      </span>
                      <span className="flex items-center gap-1.5">
                        <DoorOpen size={14}/>{s.room_name}
                      </span>
                    </div>
                  </div>
                  <Link to={"/pacientes/" + s.pet_id}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline">
                    Ver ficha ({s.record_number}) <ArrowUpRight size={14}/>
                  </Link>
                </div>

                <div className="grid gap-3 border-t pt-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-slate-500">Paciente y tutor</p>
                    <p className="font-semibold text-slate-900">
                      {s.pet_name} <span className="font-normal text-slate-600">· {[s.species, s.breed].filter(Boolean).join(" / ")}</span>
                    </p>
                    <p className="text-xs text-slate-600">{s.owner_name}</p>
                    {s.owner_phone && (
                      <a href={"https://wa.me/" + s.owner_phone.replace(/\D/g, "")} target="_blank" rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs text-teal-700 hover:underline">
                        <MessageCircle size={13}/>{s.owner_phone}
                      </a>
                    )}
                    {s.alert && (
                      <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs text-amber-900">
                        <TriangleAlert size={12}/>{s.alert}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-xs text-slate-500">Cirujano</p>
                    <p className="font-semibold text-slate-900">{s.veterinarian_name}</p>
                    <p className="text-xs text-teal-700">{s.veterinarian_specialty || "Sin especialidad"}</p>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs text-slate-500">Preparación</p>
                    <div className="flex flex-wrap gap-1.5">
                      <span className={"rounded-full px-2.5 py-0.5 text-xs font-medium " + (preop ? preopStates[preop.result][1] : "bg-slate-100 text-slate-700")}>
                        {preop ? preopStates[preop.result][0] : "Sin prequirúrgico"}
                      </span>
                      <span className={"rounded-full px-2.5 py-0.5 text-xs font-medium " + (s.confirmed_at ? "bg-teal-100 text-teal-800" : "bg-slate-100 text-slate-700")}>
                        {s.confirmed_at ? "Confirmada" : "Sin confirmar"}
                      </span>
                    </div>
                    {preop && (
                      <p className="text-xs text-slate-600 line-clamp-2" title={preop.findings}>
                        {preop.veterinarian_name}: {preop.findings}
                      </p>
                    )}
                  </div>
                </div>

                {s.instructions && (
                  <p className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                    <strong>Indicaciones:</strong> {s.instructions}
                  </p>
                )}

                {!["completed", "cancelled"].includes(s.status) && (
                  <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                    {canEvaluate && (
                      <button type="button" className="secondary" disabled={isBusy}
                        onClick={() => setEvaluating(s)}>
                        <Stethoscope size={15}/>Evaluación prequirúrgica
                      </button>
                    )}
                    {canSchedule && s.status === "planned" && !s.confirmed_at && (
                      <button type="button" className="secondary" disabled={isBusy}
                        onClick={() => runUpdate(s, { confirm: true })}>
                        <ShieldCheck size={15}/>Confirmar cirugía
                      </button>
                    )}
                    {canActOnThis && s.status === "planned" && (
                      <button type="button" className="primary disabled:opacity-50" disabled={isBusy}
                        onClick={() => runUpdate(s, { status: "in_progress" })}>
                        <Play size={15}/>Iniciar cirugía
                      </button>
                    )}
                    {canActOnThis && s.status === "in_progress" && (
                      <button type="button" className="primary disabled:opacity-50" disabled={isBusy}
                        onClick={() => runUpdate(s, { status: "completed" }, "¿Marcar esta cirugía como finalizada?")}>
                        <CheckCircle2 size={15}/>Finalizar cirugía
                      </button>
                    )}
                    {canSchedule && s.status === "planned" && (
                      <button type="button" className="secondary ml-auto text-red-700" disabled={isBusy}
                        onClick={() => runUpdate(s, { status: "cancelled" }, "¿Cancelar la cirugía de " + s.pet_name + "? Se liberará el quirófano.")}>
                        Cancelar
                      </button>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {creating && (
        <NewSurgeryDialog
          patients={patients}
          surgeryTypes={surgeryTypes}
          vets={vets}
          rooms={rooms}
          shifts={shifts}
          onSubmit={createSurgery}
          close={() => setCreating(false)}
        />
      )}
      {manageTypes && (
        <SurgeryTypesDialog
          types={surgeryTypes}
          onCreate={createSurgeryType}
          onArchive={archiveSurgeryType}
          close={() => setManageTypes(false)}
        />
      )}
      {evaluating && (
        <PreOpDialog
          surgery={evaluating}
          account={account}
          vets={vets}
          onSubmit={addPreOp}
          close={() => setEvaluating(null)}
        />
      )}
    </div>
  )
}
