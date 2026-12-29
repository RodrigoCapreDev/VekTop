import React from "react"
import { Bell, BriefcaseMedical, CalendarDays, ChevronsUpDown, Settings, Users } from "lucide-react"

const appointments = [
  ["09:15", "waiting", "En espera", "Rocco", "Perro", "Control post-operatorio"],
  ["09:00", "confirmed", "Confirmado", "Toby", "Perro", "Limpieza dental"],
  ["09:30", "attended", "Atendido", "Bono", "Perro", "Ecografía abdominal"],
  ["10:00", "confirmed", "Confirmado", "Simón", "Perro", "Consulta dermatológica"],
  ["10:30", "pending", "Pendiente", "Kira", "Gato", "Retiro de puntos"],
  ["11:15", "confirmed", "Confirmado", "Olivia", "Gato", "Radiografía de tórax"],
]

const badges = {
  waiting: "bg-status-waiting text-on-status-waiting",
  confirmed: "bg-status-confirmed text-on-status-confirmed",
  attended: "bg-status-attended text-on-status-attended",
  pending: "bg-status-pending text-on-status-pending",
}

function AppointmentRows() {
  return appointments.map(([time, status, label, pet, species, reason], index) => (
    <React.Fragment key={pet}>
      {index % 3 === 0 && (
        <span className="pt-1 pr-1 text-right font-mono text-mono-sm text-on-surface-variant">
          {time.slice(0, 2)}:00
        </span>
      )}
      <div className="flex flex-col gap-1 rounded border bg-surface-container-low p-2">
        <div className="flex items-center justify-between gap-1">
          <span className="font-mono text-mono-sm text-on-surface-variant">{time}</span>
          <span className={`rounded-full px-1 py-0.5 text-label-sm ${badges[status]}`}>{label}</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-title-sm">{pet}</span>
          <span className="rounded-sm bg-surface-container px-1 text-label-sm text-on-surface-variant">{species}</span>
        </div>
        <span className="truncate text-label-sm text-on-surface-variant">{reason}</span>
      </div>
    </React.Fragment>
  ))
}

export default function AgendaPreview({ onDemo }) {
  return (
    <div className="w-full rounded-lg border bg-surface-container-lowest overflow-hidden">
      <div className="h-9 px-gutter-lg bg-surface-container-low border-b flex items-center justify-between">
        <div className="flex items-center gap-gutter-xs" aria-hidden="true">
          <span className="w-2.5 h-2.5 rounded-full bg-outline-variant"></span>
          <span className="w-2.5 h-2.5 rounded-full bg-outline-variant"></span>
          <span className="w-2.5 h-2.5 rounded-full bg-outline-variant"></span>
        </div>
        <span className="font-mono text-mono-sm text-on-surface-variant">app.vektop.com.ar/agenda</span>
        <span className="hidden sm:inline text-label-sm text-on-surface-variant">Sede Palermo</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)] xl:grid-cols-[200px_minmax(0,1fr)_300px] bg-surface">
        <div className="hidden lg:flex flex-col justify-between p-gutter-md bg-surface-container-low border-r">
          <div className="flex flex-col gap-gutter-md">
            <div className="flex items-center gap-gutter-sm px-gutter-xs">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2" y="2" width="20" height="20" rx="5" className="fill-primary-container"></rect>
                <path d="M7.5 8.5L12 16.5L16.5 8.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"></path>
              </svg>
              <span className="text-title-sm">VEKTOP</span>
            </div>
            <div className="px-gutter-sm py-gutter-xs rounded bg-surface-container border flex items-center justify-between">
              <span className="text-label-sm truncate">Sede Palermo · CABA</span>
              <ChevronsUpDown size={14} aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-gutter-2xs">
              <div className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded bg-surface-container-high border text-primary">
                <CalendarDays size={14} aria-hidden="true" />
                <span className="text-label-md">Agenda</span>
              </div>
              <div className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded text-on-surface-variant">
                <BriefcaseMedical size={14} aria-hidden="true" />
                <span className="text-label-md">Pacientes</span>
              </div>
              <div className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded text-on-surface-variant">
                <Users size={14} aria-hidden="true" />
                <span className="text-label-md">Tutores</span>
              </div>
              <div className="flex items-center justify-between px-gutter-sm py-gutter-xs rounded text-on-surface-variant">
                <span className="flex items-center gap-gutter-sm">
                  <Bell size={14} aria-hidden="true" />
                  <span className="text-label-md">Recordatorios</span>
                </span>
                <span className="px-gutter-xs rounded-full bg-secondary-container text-on-secondary-container text-label-sm tabular-nums">4</span>
              </div>
              <div className="flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded text-on-surface-variant">
                <Settings size={14} aria-hidden="true" />
                <span className="text-label-md">Configuración</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm pt-gutter-md border-t">
            <div className="w-7 h-7 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
              <span className="text-label-sm">CM</span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-label-md truncate">Camila Méndez</span>
              <span className="text-label-sm text-on-surface-variant">Recepción</span>
            </div>
          </div>
        </div>
        <div className="flex flex-col min-w-0">
          <div className="min-h-12 flex-wrap py-2 px-3 bg-surface-container-low border-b flex items-center justify-between gap-gutter-md">
            <div className="flex items-baseline gap-gutter-sm">
              <span className="text-title-md">Agenda</span>
              <span className="text-label-sm text-on-surface-variant">Mar 29 Dic, 2026</span>
            </div>
            <div className="flex items-center gap-gutter-sm">
              <span className="hidden sm:inline-flex px-gutter-sm py-gutter-2xs rounded bg-surface-container border text-label-sm">Hoy</span>
              <span className="hidden sm:inline-flex px-gutter-sm py-gutter-2xs rounded bg-surface-container border text-label-sm text-on-surface-variant">Todos (3)</span>
              <button onClick={onDemo} className="inline-flex items-center gap-gutter-2xs px-gutter-sm py-gutter-2xs rounded bg-primary text-on-primary text-label-sm">+ Nuevo turno</button>
            </div>
          </div>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Turnos por profesional">
            <div className="min-w-[584px] p-gutter-md grid grid-cols-[48px_repeat(3,minmax(0,1fr))] gap-gutter-sm">
              <div></div>
              <div className="px-gutter-sm py-gutter-xs rounded-sm bg-surface-container border">
                <span className="text-title-sm block truncate">Dra. V. Gómez</span>
              </div>
              <div className="px-gutter-sm py-gutter-xs rounded-sm bg-surface-container border">
                <span className="text-title-sm block truncate">Dr. T. Alarcón</span>
              </div>
              <div className="px-gutter-sm py-gutter-xs rounded-sm bg-surface-container border">
                <span className="text-title-sm block truncate">Dra. S. Roldán</span>
              </div>
              <AppointmentRows />
            </div>
          </div>
        </div>
        <div className="hidden xl:flex flex-col justify-between p-gutter-md bg-surface-container-low border-l">
          <div className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between border-b pb-gutter-sm">
              <span className="text-title-sm">Nuevo turno</span>
              <span className="text-label-sm text-primary">+ Alta rápida</span>
            </div>
            <div className="p-gutter-sm rounded bg-surface-container border flex items-center justify-between">
              <span className="text-label-md">Martín Pereyra · Rocco</span>
              <span className="font-mono text-mono-sm text-on-surface-variant">HC-1042</span>
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <div className="p-gutter-xs rounded bg-surface-container border">
                <span className="font-mono text-mono-sm tabular-nums">29/12/2026</span>
              </div>
              <div className="p-gutter-xs rounded bg-surface-container border">
                <span className="font-mono text-mono-sm tabular-nums">11:30</span>
              </div>
            </div>
            <div className="p-gutter-sm rounded bg-surface-container border flex items-center justify-between">
              <span className="text-label-sm">Recordatorio 24 h antes</span>
              <span className="inline-flex h-4 w-7 items-center rounded-full bg-primary px-0.5 justify-end" aria-hidden="true">
                <span className="h-3 w-3 rounded-full bg-on-primary"></span>
              </span>
            </div>
          </div>
          <div className="pt-gutter-md flex justify-end">
            <button onClick={onDemo} className="px-gutter-md py-gutter-xs rounded bg-primary text-on-primary text-label-md">Confirmar turno</button>
          </div>
        </div>
      </div>
    </div>
  )
}
