import React, { useMemo, useState } from "react"
import { Link, useOutletContext, useSearchParams } from "react-router-dom"
import {
  ArrowUpRight, Cat, CheckCircle2, Clock3, Dog, DoorOpen,
  PawPrint, Play, Receipt, RefreshCw, Stethoscope, TriangleAlert, UserCheck, Zap,
} from "lucide-react"
import { formatDay, states } from "../data/mockData"
import WaitTimer, { OverbookingBadge, elapsedSecondsSince } from "../components/appointments/WaitTimer"
import { consultationView } from "../components/layout/SectionNav"
import AppointmentModal from "../components/appointments/AppointmentModal"

function AnimalBadge({ species }) {
  const Icon = { Perro: Dog, Canino: Dog, Gato: Cat, Felino: Cat }[species] || PawPrint
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
      <Icon size={20} strokeWidth={1.8} aria-hidden="true"/>
    </span>
  )
}

export default function ConsultationsPage({
  account,
  today,
  vets,
  shifts,
  rooms,
  patients,
  appointments,
  encounters,
  loading,
  error,
  onRefresh,
  onMarkWaiting,
  onStartConsultation,
  onSaveAppointment,
}) {
  const { mine, toggle } = useOutletContext()
  const [params] = useSearchParams()
  const view = consultationView(params)
  const summary = view === "resumen"
  const [vetFilter, setVetFilter] = useState("")
  const [modal, setModal] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState("")

  const canStart = account?.role === "admin" || account?.role === "veterinarian"
  const activeVetId = mine ? (account.veterinarian_id || "") : vetFilter
  const currentVet = mine ? vets.find(v => v.id === account.veterinarian_id) : null

  // Filtramos solo consultas (cirugías viven en Quirófano) y por profesional si corresponde
  const visibleAppts = useMemo(() => {
    return appointments.filter(a => {
      if (a.surgeryId || a.roomKind === "surgery") return false
      if (activeVetId && a.vetId !== activeVetId) return false
      return true
    })
  }, [appointments, activeVetId])

  const openEncounters = useMemo(() => {
    return encounters
      .filter(e => e.status === "open" && (!activeVetId || e.veterinarian_id === activeVetId))
      .sort((a, b) => Date.parse(a.opened_at) - Date.parse(b.opened_at))
  }, [encounters, activeVetId])

  const openEncounterApptIds = useMemo(
    () => new Set(openEncounters.map(e => e.appointment_id).filter(Boolean)),
    [openEncounters]
  )

  // Cola de espera FIFO por waitingSince (el que llegó primero arriba)
  const waitingQueue = useMemo(() => {
    return visibleAppts
      .filter(a => a.status === "waiting" && !openEncounterApptIds.has(a.id) && a.encounterStatus !== "open")
      .sort((a, b) => {
        const wa = a.waitingSince ? Date.parse(a.waitingSince) : Number.MAX_SAFE_INTEGER
        const wb = b.waitingSince ? Date.parse(b.waitingSince) : Number.MAX_SAFE_INTEGER
        if (wa !== wb) return wa - wb
        return a.start.localeCompare(b.start)
      })
  }, [visibleAppts, openEncounterApptIds])

  const upcomingToday = useMemo(() => {
    return visibleAppts
      .filter(a => a.status === "pending" || a.status === "confirmed")
      .sort((a, b) => a.start.localeCompare(b.start))
  }, [visibleAppts])

  const attendedToday = useMemo(() => {
    const encByAppt = new Map(
      encounters.filter(e => e.appointment_id).map(e => [e.appointment_id, e])
    )
    const attended = visibleAppts
      .filter(a => a.status === "attended")
      .map(a => {
        const enc = encByAppt.get(a.id)
        return {
          ...a,
          orderId: enc?.order_id || null,
          orderStatus: enc?.order_status || null,
          orderLinesCount: enc?.order_lines?.length || 0,
        }
      })
    const ids = new Set(attended.map(a => a.id))
    for (const enc of encounters) {
      if (enc.status !== "closed" || enc.day !== today || ids.has(enc.appointment_id)) continue
      if (activeVetId && enc.veterinarian_id !== activeVetId) continue
      attended.push({
        id: enc.id, patientId: enc.pet_id, pet: enc.pet_name, owner: enc.owner_name,
        start: enc.opened_time, room: enc.room_name, vetName: enc.veterinarian_name,
        reason: enc.latest_note?.reason || enc.appointment_reason || "Consulta clínica",
        isOverbooking: enc.appointment_is_overbooking,
        orderId: enc.order_id || null,
        orderStatus: enc.order_status || null,
        orderLinesCount: enc.order_lines?.length || 0,
      })
    }
    return attended.sort((a, b) => b.start.localeCompare(a.start))
  }, [visibleAppts, encounters, today, activeVetId])

  const overbookingCount = visibleAppts.filter(a => a.isOverbooking && a.status !== "cancelled").length
  const longestWaiting = waitingQueue.reduce((oldest, item) => {
    if (!item.waitingSince) return oldest
    if (!oldest?.waitingSince) return item
    return (elapsedSecondsSince(item.waitingSince) ?? 0) > (elapsedSecondsSince(oldest.waitingSince) ?? 0)
      ? item
      : oldest
  }, null)

  async function runRowAction(id, fn) {
    setActionError("")
    setBusyId(id)
    try {
      await fn()
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="w-full shrink-0 space-y-5">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center gap-3">
        {toggle}
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Consultas</h1>
          <p className="text-sm text-slate-600 first-letter:uppercase">
            {formatDay(today)}
            {mine && currentVet ? ` · ${currentVet.full_name}${currentVet.specialty ? ` (${currentVet.specialty})` : ""}` : ""}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!mine && (
            <select
              aria-label="Filtrar consultas por profesional"
              value={vetFilter}
              onChange={e => setVetFilter(e.target.value)}
              className="field w-auto">
              <option value="">Todos los profesionales</option>
              {vets.map(v => (
                <option key={v.id} value={v.id}>
                  {v.full_name}{v.specialty ? " · " + v.specialty : ""}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="secondary"
            onClick={onRefresh}
            aria-label="Actualizar cola de consultas"
            title="Actualizar">
            <RefreshCw size={15} className={loading ? "animate-spin" : ""}/>
            <span className="hidden sm:inline">Actualizar</span>
          </button>
          <button
            type="button"
            disabled={!vets.length || !rooms.length}
            onClick={() => setModal({ item: {}, overbooking: true })}
            className="primary disabled:opacity-50">
            <Zap size={16}/>Sobreturno
          </button>
        </div>
      </div>

      {/* KPIs en vivo */}
      {summary && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">En sala de espera</span>
            <span className="size-2 rounded-full bg-sky-500"/>
          </div>
          <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-2">
            <strong className="text-2xl font-semibold tabular-nums text-slate-900">{waitingQueue.length}</strong>
            {longestWaiting?.waitingSince && (
              <WaitTimer since={longestWaiting.waitingSince} prefix="Máx." compact/>
            )}
          </div>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">En consultorio</span>
            <span className="size-2 rounded-full bg-teal-600"/>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <strong className="text-2xl font-semibold tabular-nums text-slate-900">{openEncounters.length}</strong>
            <span className="text-xs text-slate-500">Consultas abiertas</span>
          </div>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Sobreturnos hoy</span>
            <Zap size={14} className="text-violet-700"/>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <strong className="text-2xl font-semibold tabular-nums text-slate-900">{overbookingCount}</strong>
            <span className="text-xs text-slate-500">Sin turno previo</span>
          </div>
        </div>

        <div className="rounded-xl border bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">Atendidos hoy</span>
            <CheckCircle2 size={14} className="text-emerald-600"/>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <strong className="text-2xl font-semibold tabular-nums text-slate-900">{attendedToday.length}</strong>
            <span className="text-xs text-slate-500">{upcomingToday.length} por llegar</span>
          </div>
        </div>
      </div>}

      {(error || actionError) && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {actionError || error}
        </p>
      )}

      {/* 1. Cola de espera en vivo */}
      {(summary || view === "espera") && <section aria-labelledby="queue-heading" className="overflow-hidden rounded-xl border">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Clock3 size={18} className="text-sky-700"/>
            <h2 id="queue-heading" className="text-base font-semibold text-slate-900">
              Cola de espera
            </h2>
            <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold text-sky-900">
              {waitingQueue.length}
            </span>
          </div>
          <p className="text-xs text-slate-500">Ordenados por llegada · El relojito corre automáticamente</p>
        </header>

        {!waitingQueue.length ? (
          <div className="p-8 text-center text-sm text-slate-600">
            <p className="font-medium text-slate-800">No hay pacientes esperando en este momento.</p>
            <p className="mt-1 text-xs text-slate-500">
              Cuando recepción o vos marquen un turno como <strong>En espera</strong> —o carguen un <strong>Sobreturno</strong>— va a aparecer acá con el relojito activo.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {waitingQueue.map((item, idx) => (
              <li key={item.id} className="flex flex-wrap items-center gap-4 px-5 py-4 transition-colors hover:bg-slate-50/70">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700 tabular-nums">
                  #{idx + 1}
                </span>
                <AnimalBadge species={item.species}/>
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={"/pacientes/" + item.patientId} className="text-base font-semibold text-slate-900 hover:text-teal-800 hover:underline">
                      {item.pet}
                    </Link>
                    <span className="text-xs text-slate-500">{item.species} · {item.record}</span>
                    {item.isOverbooking && <OverbookingBadge/>}
                    {item.waitingSince && <WaitTimer since={item.waitingSince}/>}
                  </div>
                  {item.petAlert && (
                    <p className="mt-1 inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-950">
                      <TriangleAlert size={12} aria-hidden="true"/>{item.petAlert}
                    </p>
                  )}
                  <p className="mt-1 text-sm text-slate-800">{item.reason}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
                    <span>
                      Cliente:{" "}
                      <Link to={"/clientes/" + item.ownerId} className="font-medium text-teal-800 hover:underline">
                        {item.owner}
                      </Link>
                    </span>
                    <span className="inline-flex items-center gap-1"><DoorOpen size={12}/>{item.room}</span>
                    {!mine && <span>{item.vetName}</span>}
                    <span className="tabular-nums text-slate-500">Turno {item.start} h</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="secondary text-xs"
                    onClick={() => setModal({ item, overbooking: false })}>
                    Detalle
                  </button>
                  {canStart && (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => runRowAction(item.id, () => onStartConsultation(item))}
                      className="primary">
                      <Play size={15}/>{busyId === item.id ? "Iniciando…" : "Iniciar consulta"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>}

      {/* 2. En consultorio (consultas abiertas) */}
      {(view === "atencion" || (summary && !!openEncounters.length)) && (
        <section aria-labelledby="in-room-heading" className="rounded-2xl border border-teal-200 bg-white shadow-2xs">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-100 bg-teal-50/50 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <Stethoscope size={18} className="text-teal-800"/>
              <h2 id="in-room-heading" className="text-base font-semibold text-teal-950">
                En consultorio ahora
              </h2>
              <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-900">
                {openEncounters.length}
              </span>
            </div>
            <p className="text-xs text-teal-800">Consultas con evolución en curso</p>
          </header>

          <ul className="divide-y divide-slate-100">
            {!openEncounters.length && <li className="p-5 text-sm text-slate-600">No hay consultas en atención.</li>}
            {openEncounters.map(enc => (
              <li key={enc.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <AnimalBadge species={enc.species}/>
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={canStart ? `/consultas/${enc.pet_id}/${enc.id}` : `/pacientes/${enc.pet_id}`}
                      className="text-base font-semibold text-slate-900 hover:text-teal-800 hover:underline">
                      {enc.pet_name}
                    </Link>
                    <span className="text-xs text-slate-500">{enc.species} · {enc.record_number}</span>
                    {enc.appointment_is_overbooking && <OverbookingBadge/>}
                    <WaitTimer since={enc.opened_at} prefix="En atención" neutral/>
                    {enc.latest_note && !enc.latest_note.signed_at && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                        Borrador guardado
                      </span>
                    )}
                    {enc.order_lines?.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800">
                        <Receipt size={11}/>{enc.order_lines.length} en comanda
                      </span>
                    )}
                  </div>
                  {enc.pet_alert && (
                    <p className="mt-1 inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-950">
                      <TriangleAlert size={12} aria-hidden="true"/>{enc.pet_alert}
                    </p>
                  )}
                  <p className="mt-1 text-sm text-slate-800">
                    {enc.latest_note?.reason || enc.appointment_reason || "Consulta clínica en curso"}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600">
                    <span>
                      Cliente:{" "}
                      <Link to={"/clientes/" + enc.owner_id} className="font-medium text-teal-800 hover:underline">
                        {enc.owner_name}
                      </Link>
                    </span>
                    <span className="inline-flex items-center gap-1"><DoorOpen size={12}/>{enc.room_name}</span>
                    {!mine && <span>{enc.veterinarian_name}</span>}
                    <span className="tabular-nums text-slate-500">Abierta {enc.opened_time} h</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/pacientes/${enc.pet_id}`} className="secondary text-xs">
                    Ficha <ArrowUpRight size={14}/>
                  </Link>
                  {canStart && (
                    <Link to={`/consultas/${enc.pet_id}/${enc.id}`} className="primary">
                      <Stethoscope size={15}/>Continuar consulta
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 3. Próximos turnos de hoy (por llegar) */}
      {(summary || view === "espera") && <section aria-labelledby="upcoming-heading" className="overflow-hidden rounded-xl border">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <UserCheck size={18} className="text-slate-700"/>
            <h2 id="upcoming-heading" className="text-base font-semibold text-slate-900">
              Turnos de hoy por llegar
            </h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {upcomingToday.length}
            </span>
          </div>
          <p className="text-xs text-slate-500">Marcá “Llegó” para pasar a sala de espera y activar el relojito</p>
        </header>

        {!upcomingToday.length ? (
          <p className="p-6 text-center text-sm text-slate-500">No quedan turnos pendientes ni confirmados para hoy.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {upcomingToday.map(item => {
              const [statusLabel, , badge] = states[item.status]
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-4 px-5 py-3.5 hover:bg-slate-50/70">
                  <span className="w-14 shrink-0 text-base font-semibold tabular-nums text-slate-900">
                    {item.start}
                  </span>
                  <div className="min-w-0 flex-1 basis-56">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={"/pacientes/" + item.patientId} className="font-semibold text-slate-900 hover:text-teal-800 hover:underline">
                        {item.pet}
                      </Link>
                      <span className="text-xs text-slate-500">{item.species}</span>
                      {item.isOverbooking && <OverbookingBadge compact/>}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badge}`}>{statusLabel}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-700">
                      {item.reason} · Cliente: {item.owner} · {item.room}
                      {!mine ? ` · ${item.vetName}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => runRowAction(item.id, () => onMarkWaiting(item))}
                      className="secondary border-sky-200 bg-sky-50 text-xs text-sky-900 hover:bg-sky-100">
                      <Clock3 size={14}/>{busyId === item.id ? "Guardando…" : "Llegó (En espera)"}
                    </button>
                    {canStart && (
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => runRowAction(item.id, () => onStartConsultation(item))}
                        className="secondary text-xs">
                        <Play size={13}/>Iniciar
                      </button>
                    )}
                    <button
                      type="button"
                      className="secondary text-xs"
                      onClick={() => setModal({ item, overbooking: false })}>
                      Detalle
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>}

      {/* 4. Atendidos hoy */}
      {(view === "finalizadas" || (summary && !!attendedToday.length)) && (
        <details key={view} open={!summary} className="overflow-hidden rounded-xl border">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={17} className="text-emerald-600"/>
              Finalizadas hoy ({attendedToday.length})
            </span>
            {summary && <span className="text-xs font-normal text-slate-500">Ver detalle</span>}
          </summary>
          <ul className="divide-y divide-slate-100 border-t">
            {!attendedToday.length && <li className="p-5 text-sm text-slate-600">Todavía no hay consultas finalizadas hoy.</li>}
            {attendedToday.map(item => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium tabular-nums text-slate-500">{item.start} h</span>
                    <Link to={"/pacientes/" + item.patientId} className="font-semibold text-slate-900 hover:text-teal-800 hover:underline">
                      {item.pet}
                    </Link>
                    {item.isOverbooking && <OverbookingBadge compact/>}
                    {!mine && item.orderStatus === "closed" && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                        Facturada
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{item.reason} · {item.owner} · {item.room}{!mine ? ` · ${item.vetName}` : ""}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!mine && item.orderId && item.orderStatus === "open" && (
                    <Link to={`/caja?vista=open&comanda=${item.orderId}`} className="primary py-1 text-xs">
                      <Receipt size={13}/>
                      Facturar{item.orderLinesCount > 0 ? ` (${item.orderLinesCount})` : ""}
                    </Link>
                  )}
                  <Link to={"/pacientes/" + item.patientId} className="secondary py-1 text-xs">
                    Ver historia clínica <ArrowUpRight size={13}/>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}

      {modal && (
        <AppointmentModal
          item={modal.item}
          vets={vets}
          shifts={shifts}
          rooms={rooms}
          patients={patients}
          initialOverbooking={modal.overbooking}
          mine={mine}
          canEditSchedule={!mine}
          onStartConsultation={canStart ? onStartConsultation : null}
          day={today}
          vetId={activeVetId || vets[0]?.id}
          close={() => setModal(null)}
          submit={onSaveAppointment}
        />
      )}
    </div>
  )
}
