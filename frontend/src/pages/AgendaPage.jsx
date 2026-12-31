import React, { useRef, useState } from "react"
import { Link, useOutletContext } from "react-router-dom"
import { ArrowRight, Clock3, List, Play, Plus, Stethoscope, TriangleAlert, X, Zap } from "lucide-react"
import MetricValue from "../components/MetricValue"
import ScheduleNavigation from "../components/ScheduleNavigation"
import { formatDay, localDay, shift } from "../data/mockData"
import { shiftsForDay, overlaps } from "../data/shifts"
import AppointmentList from "../components/appointments/AppointmentList"
import AppointmentCard from "../components/appointments/AppointmentCard"
import AppointmentModal from "../components/appointments/AppointmentModal"
import WaitTimer, { OverbookingBadge } from "../components/appointments/WaitTimer"

function initialsOf(name) {
  const words = name.replace(/^(Dr\.|Dra\.)\s+/i, "").trim().split(/\s+/)
  return words.slice(0, 2).map(w => w[0] || "").join("").toUpperCase()
}

function ColumnHeader({ column, week, pending }) {
  const dialog = useRef(null)
  const { title, subtitle, data, slots } = column
  return (
    <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-l bg-slate-50 px-2 py-1.5">
      {!week && (
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-100 text-xs font-semibold text-teal-800">
          {initialsOf(title)}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold first-letter:uppercase">{title}</span>
        {subtitle && <span className="block truncate text-xs text-teal-700">{subtitle}</span>}
      </div>
      <span className="rounded-full border bg-white px-2 py-0.5 text-xs font-medium text-slate-600"
        aria-label={pending ? undefined : data.length + " turnos"}><MetricValue pending={pending} value={data.length}/></span>
      <button type="button" aria-label={"Ver horarios de " + title} title="Horarios y consultorios"
        className="rounded-md p-1.5 text-slate-500 hover:bg-teal-100 hover:text-teal-800"
        onClick={() => dialog.current.showModal()}>
        <Clock3 size={16}/>
      </button>
      <dialog ref={dialog} aria-label={"Horarios de " + title}
        className="m-auto w-[min(92vw,410px)] rounded-2xl border bg-white p-5 text-sm text-slate-900 shadow-xl backdrop:bg-slate-900/35">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-teal-700">Horarios y consultorios</p>
            <h2 className="mt-1 font-semibold">{title}</h2>
            {subtitle && <p className="text-xs text-slate-600">{subtitle}</p>}
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 hover:bg-slate-100"
            onClick={() => dialog.current.close()}><X size={18}/></button>
        </div>
        {!slots.length && <p className="text-slate-600">Sin atención este día.</p>}
        {slots.map(r => (
          <div key={r.id} className="border-t py-3">
            {week && (
              <div className="mb-1">
                <p className="font-medium">{r.veterinarian_name}</p>
                {r.veterinarian_specialty && <p className="text-xs text-teal-700">{r.veterinarian_specialty}</p>}
              </div>
            )}
            <div className="flex justify-between gap-2 text-slate-600">
              <span className="tabular-nums">{r.start_local}–{r.end_local}</span>
              <span>{r.room_name}</span>
            </div>
          </div>
        ))}
      </dialog>
    </div>
  )
}

export default function AgendaPage({
  initialList,
  pending,
  account,
  vets,
  shifts,
  rooms = [],
  patients,
  items,
  waitingToday = [],
  day,
  setDay,
  week,
  setWeek,
  save,
  onStartConsultation = null,
}) {
  const { mine, toggle } = useOutletContext()
  const [listView, setListView] = useState(initialList)
  const [filter, setFilter] = useState("")
  const [editing, edit] = useState(null)
  const [startingId, setStartingId] = useState(null)
  const [queueError, setQueueError] = useState("")

  const waitingConsults = waitingToday.filter(a => !a.surgeryId && a.roomKind !== "surgery")

  async function handleQuickStart(appt) {
    if (!onStartConsultation) return
    setQueueError("")
    setStartingId(appt.id)
    try {
      await onStartConsultation(appt)
    } catch (err) {
      setQueueError(err.message)
    } finally {
      setStartingId(null)
    }
  }

  const selectedVetId = mine ? (account.veterinarian_id || "") : filter
  const visibleVets = vets.filter(v => !selectedVetId || v.id === selectedVetId)
  const visibleVetIds = new Set(visibleVets.map(v => v.id))
  const currentVet = mine ? vets.find(v => v.id === account.veterinarian_id) : null
  const days = Array.from({ length: week ? 7 : 1 }, (_, i) => shift(day, i))

  const list = items
    .filter(a => days.includes(a.day) && visibleVetIds.has(a.vetId))
    .sort((a, b) => a.start.localeCompare(b.start))

  const columns = week
    ? days.map(date => ({
        key: date,
        title: formatDay(date, true),
        subtitle: "",
        slots: visibleVets.flatMap(v => shiftsForDay(shifts, date, v.id)),
        data: list.filter(a => a.day === date),
      }))
    : visibleVets.map(v => ({
        key: v.id,
        title: v.full_name,
        subtitle: v.specialty || "Sin especialidad",
        slots: shiftsForDay(shifts, day, v.id),
        data: list.filter(a => a.vetId === v.id),
      }))

  const ranges = columns.flatMap(c => [
    ...c.slots.map(r => ({ start: r.start_local, end: r.end_local })),
    ...c.data,
  ])
  const firstHour = Math.min(8, ...ranges.map(r => +r.start.slice(0, 2)))
  const finalHour = Math.max(19, ...ranges.map(r => +r.end.slice(0, 2) + (r.end.endsWith(":00") ? 0 : 1)))
  const metrics = [
    ["", week ? "Turnos de la semana" : day === localDay() ? "Turnos hoy" : "Turnos del día", "bg-teal-700"],
    ["confirmed", "Confirmados", "bg-emerald-500"],
    ["waiting", "En espera", "bg-sky-500"],
    ["pending", "Sin confirmar", "bg-amber-400"],
  ]

  return <>
    <div className="flex flex-wrap items-center gap-3">
      {toggle}
      <h1 className="text-2xl font-semibold tracking-tight">{mine ? "Mis turnos" : "Agenda"}</h1>
      <span className="text-sm text-slate-600 first-letter:uppercase">
        {formatDay(day)}{week && " – " + formatDay(days[6], true)}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {mine ? (
          <>
            <Link to="/consultas" className="secondary">
              <Stethoscope size={15}/>Consultas
              {waitingConsults.length > 0 && (
                <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-xs font-semibold text-sky-900">
                  {waitingConsults.length}
                </span>
              )}
            </Link>
            <button type="button" disabled={!vets.length || !rooms.length}
              className="primary disabled:opacity-50"
              onClick={() => edit({ _overbooking: true })}>
              <Zap size={16}/>Sobreturno
            </button>
          </>
        ) : (
          <>
            <button type="button" disabled={!vets.length || !rooms.length}
              className="secondary border-violet-200 bg-violet-50 text-violet-900 hover:bg-violet-100 disabled:opacity-50"
              onClick={() => edit({ _overbooking: true })}>
              <Zap size={15}/>Sobreturno
            </button>
            <button type="button" disabled={!vets.length} className="primary disabled:opacity-50"
              onClick={() => edit({})}>
              <Plus size={16}/>Nuevo turno
            </button>
          </>
        )}
      </div>
    </div>

    {mine && waitingConsults.length > 0 && (
      <section aria-label="Pacientes en sala de espera ahora"
        className="mt-2.5 rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-sky-950">
            <Clock3 size={16} className="text-sky-700"/>
            <span>En espera ahora ({waitingConsults.length})</span>
          </div>
          <Link to="/consultas?vista=espera" className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:underline">
            Abrir cola completa en Consultas <ArrowRight size={13}/>
          </Link>
        </div>
        {queueError && <p role="alert" className="mt-2 text-xs text-red-700">{queueError}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {waitingConsults.map((a, idx) => (
            <div key={a.id}
              className="flex min-w-0 flex-1 basis-72 items-center justify-between gap-3 rounded-lg border border-sky-200/80 bg-white px-3 py-2 shadow-2xs">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-slate-500">#{idx + 1}</span>
                  <strong className="truncate text-slate-900">{a.pet}</strong>
                  {a.isOverbooking && <OverbookingBadge compact/>}
                  {a.waitingSince && <WaitTimer since={a.waitingSince} compact/>}
                </div>
                <p className="mt-0.5 truncate text-xs text-slate-600">
                  {a.reason} · {a.room}
                </p>
                {a.petAlert && (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-900">
                    <TriangleAlert size={11}/>{a.petAlert}
                  </p>
                )}
              </div>
              {onStartConsultation && (
                <button
                  type="button"
                  disabled={startingId === a.id}
                  onClick={() => handleQuickStart(a)}
                  className="primary shrink-0 px-2.5 py-1.5 text-xs">
                  {a.encounterStatus === "open"
                    ? <><Stethoscope size={13}/>Continuar</>
                    : <><Play size={13}/>{startingId === a.id ? "Abriendo…" : "Iniciar"}</>}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    )}

    <div className="my-2.5 flex flex-wrap items-center gap-2">
      <ScheduleNavigation day={day} setDay={setDay} week={week} setWeek={setWeek}/>
      <button type="button" className="secondary aria-pressed:bg-teal-50 aria-pressed:text-teal-800"
        aria-pressed={listView} onClick={() => setListView(!listView)}>
        <List size={16}/>Lista
      </button>
      {mine ? (
        <div className="sm:ml-auto sm:text-right">
          <p className="text-sm font-medium text-teal-800">{currentVet?.full_name || account.user}</p>
          {(currentVet?.specialty || account.veterinarian_specialty) && (
            <p className="text-xs text-slate-600">{currentVet?.specialty || account.veterinarian_specialty}</p>
          )}
        </div>
      ) : (
        <select aria-label="Filtrar por veterinario" value={filter} className="field max-sm:basis-44 max-sm:grow sm:ml-auto sm:w-auto"
          onChange={e => setFilter(e.target.value)}>
          <option value="">Todos los profesionales ({vets.length})</option>
          {vets.map(v => (
            <option key={v.id} value={v.id}>
              {v.full_name}{v.specialty ? " · " + v.specialty : ""}
            </option>
          ))}
        </select>
      )}
    </div>

    <div className="mb-2.5 grid grid-cols-2 gap-2 md:grid-cols-4">
      {metrics.map(([key, title, color]) => (
        <div key={title} className="flex items-center gap-2 rounded-lg border px-3 py-1 text-xs text-slate-600">
          <span className={"size-2 rounded-full " + color}/>{title}
          <strong className="ml-auto text-lg text-slate-900">
            <MetricValue pending={pending} value={list.filter(a => (!key && a.status !== "cancelled") || a.status === key).length}/>
          </strong>
        </div>
      ))}
    </div>

    {!columns.length ? (
      <div className="rounded-lg border bg-slate-50 p-6 text-sm text-slate-600">
        Todavía no hay profesionales activos en esta clínica. Cargalos para ver la grilla de turnos.
      </div>
    ) : !shifts.length ? (
      <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Todavía no hay horarios semanales configurados. {!mine && <>Podés cargarlos en <Link to="/horarios" className="font-semibold underline">Horarios y consultorios</Link>.</>}
      </div>
    ) : null}

    {listView && <AppointmentList days={days} list={list} pending={pending} onSelect={edit}/>}

    {!listView && !!columns.length && (
      <div className="min-h-48 flex-1 overflow-auto rounded-lg border" data-calendar-scroll tabIndex={0} aria-label="Grilla de turnos">
        <div className="grid" style={{ gridTemplateColumns: "52px repeat(" + columns.length + ", minmax(188px, 1fr))" }}>
          <div className="sticky left-0 top-0 z-20 grid place-items-center border-b bg-slate-50 text-xs text-slate-600">GMT-3</div>
          {columns.map(c => <ColumnHeader key={c.key} column={c} week={week} pending={pending}/>)}
          {Array.from({ length: finalHour - firstHour }, (_, i) => String(i + firstHour).padStart(2, "0")).map(hour => (
            <React.Fragment key={hour}>
              <div className="sticky left-0 z-[1] border-b bg-white p-2 text-xs tabular-nums text-slate-600">{hour}:00</div>
              {columns.map(c => (
                <div key={c.key} className="min-h-10 space-y-1 border-b border-l p-1">
                  {!c.slots.some(r => overlaps(
                    { start: r.start_local, end: r.end_local },
                    { start: hour + ":00", end: String(+hour + 1).padStart(2, "0") + ":00" }
                  )) && (
                    <p className="rounded bg-slate-50 py-1.5 text-center text-xs text-slate-500">Sin atención</p>
                  )}
                  {c.data.filter(a => a.start.startsWith(hour)).map(a => (
                    <div key={a.id}>
                      {week && (
                        <div className="mb-1">
                          <p className="text-xs font-medium text-slate-700">{a.vetName}</p>
                          {a.vetSpecialty && <p className="text-[11px] text-teal-700">{a.vetSpecialty}</p>}
                        </div>
                      )}
                      <AppointmentCard dense item={a} onSelect={() => edit(a)}/>
                    </div>
                  ))}
                </div>
              ))}
            </React.Fragment>
          ))}
        </div>
      </div>
    )}

    {editing && (
      <AppointmentModal
        item={editing}
        vets={vets}
        shifts={shifts}
        rooms={rooms}
        patients={patients}
        initialOverbooking={Boolean(editing._overbooking)}
        mine={mine}
        canEditSchedule={!mine}
        onStartConsultation={onStartConsultation}
        day={day}
        vetId={selectedVetId || vets[0]?.id}
        close={() => edit(null)}
        submit={async payload => {
          const saved = await save(payload)
          if (!editing.id && saved?.day) setDay(saved.day)
          if (filter && saved?.vetId) setFilter(saved.vetId)
        }}
      />
    )}
  </>
}
