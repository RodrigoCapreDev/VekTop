import React from "react"
import { Cat, ChevronRight, Dog, DoorOpen, PawPrint, StickyNote } from "lucide-react"
import { formatDay, states } from "../../data/mockData"
import WaitTimer, { OverbookingBadge } from "./WaitTimer"

function AppointmentRow({ item, onSelect }) {
  const [status, , badge] = states[item.status]
  const Animal = { Perro: Dog, Canino: Dog, Gato: Cat, Felino: Cat }[item.species] || PawPrint
  const surgery = item.surgeryId || item.roomKind === "surgery"
  return (
    <li>
      <button type="button" onClick={() => onSelect(item)}
        className="appointment-row group w-full bg-white text-left text-sm transition-colors hover:bg-teal-50/50 focus-visible:outline-offset-[-2px]">
        <span className="flex flex-col tabular-nums">
          <strong className="text-base font-semibold text-slate-900">{item.start}</strong>
          <span className="text-xs text-slate-500">{item.end}</span>
        </span>
        <span className="flex min-w-0 items-center gap-3">
          <span className="animal-icon size-10 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700">
            <Animal size={21} strokeWidth={1.7} aria-hidden="true"/>
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-1.5">
              <strong className="truncate font-semibold text-slate-900" title={item.pet}>{item.pet}</strong>
              <span className="truncate text-xs text-slate-500">{item.species}</span>
              {item.isOverbooking && <OverbookingBadge compact/>}
              {item.notes?.trim() && <StickyNote size={14} className="shrink-0 text-teal-700" aria-label="Tiene notas internas"/>}
            </span>
            <span className="block truncate text-xs text-slate-600" title={item.owner}>{item.owner}</span>
          </span>
        </span>
        <span className="visit-reason min-w-0">
          <span className="block truncate font-medium text-slate-800" title={item.reason}>{item.reason || "Sin motivo registrado"}</span>
          <span className="flex items-center gap-1 text-xs text-slate-600">
            <DoorOpen size={13} aria-hidden="true"/>
            <span className="truncate">{surgery ? "Quirófano · " : ""}{item.room || "Sin sala"}</span>
          </span>
        </span>
        <span className="visit-vet min-w-0">
          <span className="block truncate text-slate-800" title={item.vetName}>{item.vetName}</span>
          <span className="block truncate text-xs text-slate-500">{item.vetSpecialty}</span>
        </span>
        <span className="visit-status flex flex-col items-start gap-1 justify-self-start">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${badge}`}>
            <span className="size-1.5 rounded-full bg-current" />{status}
          </span>
          {item.status === "waiting" && item.waitingSince && (
            <WaitTimer since={item.waitingSince} compact/>
          )}
        </span>
        <ChevronRight size={16} className="visit-arrow text-slate-400 group-hover:text-teal-700" aria-hidden="true"/>
      </button>
    </li>
  )
}

export default function AppointmentList({ days, list, pending, onSelect }) {
  return (
    <div data-calendar-scroll className="appointment-list min-h-48 flex-1 overflow-auto rounded-xl border bg-white"
      aria-label="Lista de turnos" role="region" tabIndex={0} aria-busy={pending}>
      {pending ? <div className="m-3 h-14 rounded bg-slate-50"/> : !list.length ? (
        <p className="p-6 text-center text-sm text-slate-500">Sin turnos para esta selección.</p>
      ) : days.map(date => {
        const rows = list.filter(a => a.day === date)
        if (!rows.length) return null
        return <section key={date}>
          <header className="sticky top-0 z-10 border-b bg-slate-50">
            {days.length > 1 && (
              <h2 className="flex items-center gap-2 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-900">
                <span className="first-letter:uppercase">{formatDay(date)}</span>
                <span className="rounded-full bg-white px-2 text-xs">{rows.length}</span>
              </h2>
            )}
            <div className="appointment-row visit-head text-xs font-medium text-slate-600" aria-hidden="true">
              <span>Hora</span><span>Paciente y cliente</span><span>Motivo y sala</span><span>Profesional</span><span>Estado</span>
            </div>
          </header>
          <ul className="divide-y divide-slate-100">
            {rows.map(item => <AppointmentRow key={item.id} item={item} onSelect={onSelect}/>)}
          </ul>
        </section>
      })}
    </div>
  )
}
