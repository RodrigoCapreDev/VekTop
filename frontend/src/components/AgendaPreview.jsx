import React from "react"
import { CalendarDays, Users, Bell } from "lucide-react"
import AppointmentCard from "./appointments/AppointmentCard"
import BrandLogo from "./Brand"
import { initial, vets, clinic } from "../data/mockData"

export default function AgendaPreview({ onDemo }) {
  return <section aria-label="Vista previa de la agenda" className="w-full overflow-hidden rounded-xl border text-sm">
    <div className="flex items-center justify-between border-b bg-slate-50 px-4 py-2 text-xs text-slate-600">
      <span aria-hidden="true" className="tracking-widest text-slate-400">●●●</span>
      app.vektop.com.ar/agenda<span className="hidden sm:block">{clinic.name}</span>
    </div>
    <div className="flex">
      <div className="hidden w-48 shrink-0 space-y-5 border-r bg-slate-50 p-4 lg:block">
        <BrandLogo variant="horizontal" lazy className="h-8 w-auto" />
        <p className="mt-4 flex gap-2 rounded bg-teal-50 p-2 text-teal-700"><CalendarDays size={16}/>Agenda</p>
        <p className="flex gap-2 px-2"><Users size={16}/>Clientes</p>
        <p className="flex gap-2 px-2"><Bell size={16}/>Recordatorios</p>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between border-b p-3"><strong>Agenda</strong>
          <button className="primary" onClick={onDemo}>+ Nuevo turno</button>
        </div>
        <div className="grid gap-2 overflow-auto p-3 [grid-template-columns:repeat(3,minmax(176px,1fr))]">
          {vets.map((v,i) => <div key={v.name} className="space-y-2">
            <p className="rounded bg-slate-50 p-2 text-xs font-semibold">{v.name}</p>
            {initial.filter(a => a.vet === i).slice(0,2).map(a => <AppointmentCard key={a.id} compact item={a}/>)}
          </div>)}
        </div>
      </div>
      <div className="hidden w-64 space-y-5 border-l bg-slate-50 p-4 xl:block">
        <strong>Nuevo turno</strong>
        <p className="mt-4 rounded border bg-white p-2">Martín Pereyra · Rocco</p>
        <p>Hoy · 11:30</p><p>Recordatorio 24 h antes</p>
        <button className="primary" onClick={onDemo}>Abrir agenda</button>
      </div>
    </div>
  </section>
}
