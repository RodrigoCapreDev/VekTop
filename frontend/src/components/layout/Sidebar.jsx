import React from "react"
import { Link, NavLink, useLocation } from "react-router-dom"
import {
  CalendarDays, ChevronDown, Ellipsis, PanelLeft, Receipt,
  Settings, Stethoscope, Store,
} from "lucide-react"
import { clinic } from "../../data/mockData"
import BrandLogo from "../Brand"

export function Brand() {
  return (
    <Link to="/" className="inline-flex items-center rounded-md">
      <BrandLogo variant="horizontal" className="h-8 w-auto" />
    </Link>
  )
}

export default function Sidebar({ close, mine, account }) {
  const { pathname } = useLocation()
  const primarySections = [
    {
      to: "/pacientes",
      icon: Stethoscope,
      title: "Atención",
      subtitle: "Pacientes y clientes",
      active: pathname.startsWith("/pacientes") || pathname.startsWith("/clientes"),
    },
    {
      to: mine ? "/mis-turnos" : "/turnos",
      icon: CalendarDays,
      title: "Turnos",
      subtitle: mine ? "Mis turnos, consultas y quirófano" : "Agenda, consultas y quirófano",
      active:
        pathname.startsWith("/turnos") ||
        pathname.startsWith("/mis-turnos") ||
        pathname.startsWith("/consultas") ||
        pathname.startsWith("/quirofano") ||
        pathname.startsWith("/horarios"),
    },
    ...(!mine
      ? [
          {
            to: "/caja?vista=caja",
            icon: Receipt,
            title: "Facturación",
            subtitle: "Caja, ventas y catálogo",
            active: pathname.startsWith("/caja") || pathname.startsWith("/catalogo"),
          },
        ]
      : []),
  ]

  return (
    <aside className="flex h-full w-52 flex-col gap-4 overflow-y-auto border-r border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
      <div className="flex items-center justify-between px-2 text-slate-500">
        <Brand />
        <button type="button" aria-label="Ocultar menú" onClick={close}><PanelLeft size={18} /></button>
      </div>
      <p className="truncate px-2 text-xs font-medium text-slate-600" title={account.name}>{account.name}</p>
      <nav aria-label="Secciones principales" className="grid min-w-0 gap-1">
        {primarySections.map(({ to, icon: Icon, title, subtitle, active }) => (
          <Link key={title} to={to} title={subtitle} aria-current={active ? "page" : undefined}
            className={
              "flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 font-medium transition-colors " +
              (active
                ? "bg-teal-50 text-teal-800"
                : "text-slate-600 hover:bg-slate-100")
            }>
            <Icon size={17} className="shrink-0"/>
            <span>{title}</span>
          </Link>
        ))}

        <details className="group text-slate-600">
          <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-lg px-2.5 py-2 font-medium hover:bg-slate-100">
            <Ellipsis size={17}/>Otros
            <ChevronDown size={15} className="ml-auto transition-transform group-open:rotate-180"/>
          </summary>
          <Link to={"/c/" + clinic.slug} className="flex items-center gap-2 rounded-md px-2 py-2 hover:bg-slate-100">
            <Store size={16}/>Página de la clínica
          </Link>
        </details>
      </nav>
      <NavLink to="/configuracion" className={({ isActive }) =>
        "mt-auto flex items-center gap-2.5 rounded-lg px-2.5 py-2 font-medium " +
        (isActive ? "bg-teal-50 text-teal-800" : "text-slate-600 hover:bg-slate-100")}>
        <Settings size={18}/>Configuración
      </NavLink>
    </aside>
  )
}
