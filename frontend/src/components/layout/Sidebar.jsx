import React from "react"
import { Link, NavLink } from "react-router-dom"
import { CalendarDays, CalendarCheck, PawPrint, Monitor, Store, LogOut, PanelLeft } from "lucide-react"
import DemoProfile from "../DemoProfile"
import { clinic, vets } from "../../data/mockData"

export function Brand() {
  return <Link to="/" className="inline-flex items-center gap-2 font-semibold tracking-tight">
    <span className="grid size-6 place-items-center rounded-md bg-teal-700 text-white">V</span>VEKTOP
  </Link>
}

export default function Sidebar({ close, mine, vet, choose }) {
  const links = [
    mine ? ["/mis-turnos", CalendarCheck, "Mis turnos"] : ["/agenda", CalendarDays, "Agenda general"],
    ["/pacientes", PawPrint, "Pacientes"], ...(!mine ? [["/tv", Monitor, "Sala de espera"]] : []), ["/c/" + clinic.slug, Store, "Página de la clínica"],
  ]
  return (
    <aside className="flex h-full w-64 flex-col gap-6 overflow-auto border-r bg-slate-50 p-4 text-sm">
      <div className="flex items-center justify-between">
        <Brand />
        <button aria-label="Ocultar menú" onClick={close}><PanelLeft size={18} /></button>
      </div>
      <label className="grid gap-2 text-xs text-slate-600">Clínica activa
        <select className="field text-slate-900"><option>{clinic.name}</option></select>
      </label>
      <DemoProfile value={vet} onChange={choose}/>
      <nav className="grid gap-1">
        {links.map(([path, Icon, title]) => (
          <NavLink key={path} to={path} className={({ isActive }) =>
            "flex items-center gap-3 rounded-md px-3 py-2.5 font-medium " +
            (isActive ? "bg-teal-100 text-teal-800" : "text-slate-600 hover:bg-slate-200")}>
            <Icon size={17} />{title}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex items-center gap-2 border-t pt-4">
        <span className="grid size-9 place-items-center rounded-full bg-teal-100 text-xs font-semibold text-teal-800">
          {mine ? ["VG", "TA", "SR"][vet] : "CM"}
        </span>
        <div className="flex-1 text-xs">{mine ? vets[vet].name : "Camila Méndez"}
          <p className="mt-1 text-slate-600">{mine ? "Profesional" : "Recepción"} · Demo</p>
        </div>
        <Link to="/login" aria-label="Salir"><LogOut size={17} /></Link>
      </div>
    </aside>
  )
}
