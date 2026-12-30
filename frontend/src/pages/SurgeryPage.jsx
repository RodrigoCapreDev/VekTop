import React, { useEffect, useId, useRef, useState } from "react"
import { Link, useOutletContext } from "react-router-dom"
import {
  Activity, Check, ChevronLeft, ChevronRight, Clock3, Plus,
  Trash2, TriangleAlert, X,
} from "lucide-react"
import { formatDay, localDay, shift } from "../data/mockData"
import { clock, minutes, overlaps, shiftAssignment, shiftsForDay, weekdayOf } from "../data/shifts"
import SurgeryModal from "../components/surgery/SurgeryModal"

const surgeryCardStyles = {
  planned: ["Planificada", "border-l-amber-400", "bg-amber-100 text-amber-900"],
  in_progress: ["En curso", "border-l-sky-500", "bg-sky-100 text-sky-900"],
  completed: ["Finalizada", "border-l-emerald-500", "bg-emerald-100 text-emerald-800"],
  cancelled: ["Cancelada", "border-l-red-400", "bg-red-100 text-red-800"],
}

const durations = [30, 45, 60, 90, 120, 180]

function roomShiftsForDay(shifts, day, roomId) {
  const isoDay = weekdayOf(day) + 1
  return shifts
    .filter(r =>
      r.weekday === isoDay &&
      (!roomId || r.room_id === roomId) &&
      (!r.valid_from || r.valid_from <= day) &&
      (!r.valid_to || r.valid_to >= day)
    )
    .sort((a, b) => a.start_local.localeCompare(b.start_local))
}

function ColumnHeader({ column, week }) {
  const dialog = useRef(null)
  const { title, subtitle, data, slots } = column
  return (
    <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-l bg-slate-50 px-3 py-2.5">
      {!week && (
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-100 text-xs font-semibold text-teal-800">
          QX
        </span>
      )}
      <div className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold first-letter:uppercase">{title}</span>
        {subtitle && <span className="block truncate text-xs text-teal-700">{subtitle}</span>}
      </div>
      <span className="rounded-full border bg-white px-2 py-0.5 text-xs font-medium text-slate-600"
        aria-label={data.length + " cirugías"}>{data.length}</span>
      <button type="button" aria-label={"Ver horarios de " + title} title="Franjas de quirófano"
        className="rounded-md p-1.5 text-slate-500 hover:bg-teal-100 hover:text-teal-800"
        onClick={() => dialog.current.showModal()}>
        <Clock3 size={16}/>
      </button>
      <dialog ref={dialog} aria-label={"Franjas de " + title}
        className="m-auto w-[min(92vw,410px)] rounded-2xl border bg-white p-5 text-sm text-slate-900 shadow-xl backdrop:bg-slate-900/35">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-teal-700">Franjas de quirófano</p>
            <h2 className="mt-1 font-semibold">{title}</h2>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 hover:bg-slate-100"
            onClick={() => dialog.current.close()}><X size={18}/></button>
        </div>
        {!slots.length && <p className="text-slate-600">Sin turnos de quirófano asignados este día.</p>}
        {slots.map(r => (
          <div key={r.id} className="border-t py-3">
            <p className="font-medium text-slate-900">{r.veterinarian_name}</p>
            {r.veterinarian_specialty && <p className="text-xs text-teal-700">{r.veterinarian_specialty}</p>}
            <div className="mt-1 flex justify-between gap-2 text-slate-600">
              <span className="tabular-nums">{r.start_local}–{r.end_local}</span>
              <span>{r.room_name}</span>
            </div>
          </div>
        ))}
      </dialog>
    </div>
  )
}

function SurgeryCard({ surgery, week, onSelect }) {
  const [label, border, badge] = surgeryCardStyles[surgery.status]
  const r = surgery.readiness || {}
  const pills = [
    ["Preop", r.preop_fit],
    ["Presup.", r.estimate_accepted],
    ["Seña", r.deposit_covered],
    ["Conf.", r.confirmed],
  ]
  return (
    <button type="button" onClick={onSelect}
      className={`block w-full min-w-0 rounded-md border border-l-4 bg-white p-2.5 text-left text-xs transition hover:border-t-teal-300 hover:bg-teal-50/40 hover:shadow-sm ${border}`}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-medium tabular-nums">{surgery.start_local}–{surgery.end_local}</span>
        <span className={`rounded-full px-2 py-0.5 font-medium ${badge}`}>{label}</span>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <strong className="truncate text-sm">{surgery.pet_name}</strong>
        <span className="rounded bg-slate-100 px-1 text-slate-600">{surgery.species}</span>
        <span className="text-[11px] text-slate-500">{surgery.age_at_surgery}</span>
        {surgery.alert && (
          <TriangleAlert size={13} aria-label={"Alerta: " + surgery.alert} className="ml-auto shrink-0 text-amber-600"/>
        )}
      </div>
      <p className="mt-1 truncate font-medium text-slate-800">
        {surgery.surgery_type_code} · {surgery.surgery_type_name}
      </p>
      <div className="mt-1">
        <p className="truncate text-slate-700">{surgery.veterinarian_name}</p>
        {surgery.veterinarian_specialty && (
          <p className="truncate text-[11px] text-teal-700">{surgery.veterinarian_specialty}</p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1 border-t pt-1.5">
        {pills.map(([text, ok]) => (
          <span key={text} className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
            ok ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
          }`}>
            {ok ? "✓ " : "· "}{text}
          </span>
        ))}
        {week && <span className="ml-auto text-[10px] text-slate-500">{surgery.room_name}</span>}
      </div>
    </button>
  )
}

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

function NewSurgeryDialog({ defaultDay, patients, surgeryTypes, vets, rooms, shifts, onSubmit, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  const defaultVet = shifts[0]?.veterinarian_id || vets[0]?.id || ""
  const [vetId, setVetId] = useState(defaultVet)
  const [roomId, setRoomId] = useState(rooms[0]?.id || "")
  const [day, setDay] = useState(defaultDay)
  const [start, setStart] = useState("09:00")
  const [duration, setDuration] = useState(60)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])

  const end = start ? clock(minutes(start) + Number(duration)) : ""
  const dayShifts = shiftsForDay(shifts, day, vetId).filter(s => !roomId || s.room_id === roomId)
  const slot = start && end && shiftAssignment(shifts, vetId, day, start, end, roomId)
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
            placeholder="Ej. Ayuno sólido de 12 h y líquido de 4 h. Traer estudios prequirúrgicos."/>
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
  items,
  day,
  setDay,
  week,
  setWeek,
  createSurgery,
  updateSurgery,
  addPreOp,
  createEstimate,
  updateEstimate,
  addDeposit,
  signReport,
  createSurgeryType,
  archiveSurgeryType,
}) {
  const { toggle, mine } = useOutletContext()
  const isAdmin = account.role === "admin"
  const canSchedule = !mine

  const [vetFilter, setVetFilter] = useState("")
  const [selectedId, setSelectedId] = useState(null)
  const [creating, setCreating] = useState(false)
  const [manageTypes, setManageTypes] = useState(false)

  const days = Array.from({ length: week ? 7 : 1 }, (_, i) => shift(day, i))
  const list = surgeries
    .filter(s => days.includes(s.day) && (!vetFilter || s.veterinarian_id === vetFilter))
    .sort((a, b) => a.start_local.localeCompare(b.start_local))

  const columns = week
    ? days.map(date => ({
        key: date,
        title: formatDay(date, true),
        subtitle: "",
        slots: roomShiftsForDay(shifts, date, null).filter(s => !vetFilter || s.veterinarian_id === vetFilter),
        data: list.filter(s => s.day === date),
      }))
    : rooms.map(room => {
        const roomSlots = roomShiftsForDay(shifts, day, room.id)
          .filter(s => !vetFilter || s.veterinarian_id === vetFilter)
        const surgeons = [...new Set(roomSlots.map(s =>
          s.veterinarian_name + (s.veterinarian_specialty ? " · " + s.veterinarian_specialty : "")
        ))]
        return {
          key: room.id,
          title: room.name,
          subtitle: surgeons.join(" / ") || "Sala quirúrgica",
          slots: roomSlots,
          data: list.filter(s => s.room_id === room.id),
        }
      })

  const ranges = columns.flatMap(c => [
    ...c.slots.map(r => ({ start: r.start_local, end: r.end_local })),
    ...c.data.map(s => ({ start: s.start_local, end: s.end_local })),
  ])
  const firstHour = Math.min(8, ...ranges.map(r => +r.start.slice(0, 2)))
  const finalHour = Math.max(19, ...ranges.map(r => +r.end.slice(0, 2) + (r.end.endsWith(":00") ? 0 : 1)))

  const metrics = [
    [week ? "Cirugías de la semana" : day === localDay() ? "Cirugías hoy" : "Cirugías del día",
      list.filter(s => s.status !== "cancelled").length, "bg-teal-700"],
    ["Listas para operar",
      list.filter(s => s.status === "planned" && s.readiness?.ready_to_start).length, "bg-emerald-500"],
    ["En curso", list.filter(s => s.status === "in_progress").length, "bg-sky-500"],
    ["Finalizadas", list.filter(s => s.status === "completed").length, "bg-slate-400"],
  ]

  const selectedSurgery = selectedId ? surgeries.find(s => s.id === selectedId) : null

  return <>
    <div className="flex flex-wrap items-center gap-3">
      {toggle}
      <h1 className="text-2xl font-semibold tracking-tight">Quirófano</h1>
      <span className="text-sm text-slate-600 first-letter:uppercase">
        {formatDay(day)}{week && " – " + formatDay(days[6], true)}
      </span>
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
    </div>

    <div className="my-4 flex flex-wrap items-center gap-2">
      <button type="button" className="secondary" onClick={() => setDay(localDay())}>Hoy</button>
      {[-1, 1].map(n => (
        <button key={n} type="button" aria-label={n < 0 ? "Anterior" : "Siguiente"} className="secondary"
          onClick={() => setDay(shift(day, n * days.length))}>
          {n < 0 ? <ChevronLeft size={16}/> : <ChevronRight size={16}/>}
        </button>
      ))}
      <div className="flex rounded-md bg-slate-100 p-1">
        {["Día", "Semana"].map((title, i) => (
          <button key={title} type="button" aria-pressed={week === !!i}
            className="rounded px-3 py-1 text-sm aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
            onClick={() => setWeek(!!i)}>{title}</button>
        ))}
      </div>
      <select aria-label="Filtrar por cirujano" value={vetFilter} className="field sm:ml-auto sm:w-auto"
        onChange={e => setVetFilter(e.target.value)}>
        <option value="">Todos los cirujanos ({vets.length})</option>
        {vets.map(v => (
          <option key={v.id} value={v.id}>
            {v.full_name}{v.specialty ? " · " + v.specialty : ""}
          </option>
        ))}
      </select>
    </div>

    <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
      {metrics.map(([title, count, color]) => (
        <div key={title} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs text-slate-600">
          <span className={"size-2 rounded-full " + color}/>{title}
          <strong className="ml-auto text-lg text-slate-900">{count}</strong>
        </div>
      ))}
    </div>

    {!rooms.length ? (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
        Todavía no hay salas de tipo <strong>Cirugía</strong> configuradas.{" "}
        {!mine && <Link to="/horarios" className="font-semibold underline">Crear quirófano en Horarios y consultorios</Link>}
      </div>
    ) : (
      <div className="min-h-80 flex-1 overflow-auto rounded-lg border" tabIndex={0} aria-label="Grilla de quirófano">
        <div className="grid" style={{ gridTemplateColumns: "60px repeat(" + columns.length + ", minmax(270px, 1fr))" }}>
          <div className="sticky left-0 top-0 z-20 grid place-items-center border-b bg-slate-50 text-xs text-slate-600">GMT-3</div>
          {columns.map(c => <ColumnHeader key={c.key} column={c} week={week}/>)}
          {Array.from({ length: finalHour - firstHour }, (_, i) => String(i + firstHour).padStart(2, "0")).map(hour => (
            <React.Fragment key={hour}>
              <div className="sticky left-0 z-[1] border-b bg-white p-2 text-xs tabular-nums text-slate-600">{hour}:00</div>
              {columns.map(c => (
                <div key={c.key} className="min-h-24 space-y-2 border-b border-l p-2">
                  {!c.slots.some(r => overlaps(
                    { start: r.start_local, end: r.end_local },
                    { start: hour + ":00", end: String(+hour + 1).padStart(2, "0") + ":00" }
                  )) && (
                    <p className="rounded bg-slate-50 p-3 text-center text-xs text-slate-500">Sin turno de quirófano</p>
                  )}
                  {c.data.filter(s => s.start_local.startsWith(hour)).map(s => (
                    <SurgeryCard key={s.id} surgery={s} week={week} onSelect={() => setSelectedId(s.id)}/>
                  ))}
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>
    )}

    {selectedSurgery && (
      <SurgeryModal
        surgery={selectedSurgery}
        account={account}
        vets={vets}
        items={items}
        onUpdate={updateSurgery}
        onAddPreOp={addPreOp}
        onCreateEstimate={createEstimate}
        onUpdateEstimate={updateEstimate}
        onAddDeposit={addDeposit}
        onSignReport={signReport}
        close={() => setSelectedId(null)}
      />
    )}
    {creating && (
      <NewSurgeryDialog
        defaultDay={day}
        patients={patients}
        surgeryTypes={surgeryTypes}
        vets={vets}
        rooms={rooms}
        shifts={shifts}
        onSubmit={async body => {
          const created = await createSurgery(body)
          if (created?.day) setDay(created.day)
        }}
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
  </>
}
