import React from "react"
import { Link, NavLink } from "react-router-dom"
import { CalendarDays, CalendarCheck, PawPrint, CalendarClock, Monitor, Ellipsis, ChevronDown, Store, PanelLeft, Settings, Activity, Users, Wallet, Package } from "lucide-react"
import { clinic } from "../../data/mockData"
import BrandLogo from "../Brand"

export function Brand() {
  return (
    <Link to="/" className="inline-flex items-center rounded-md">
      <BrandLogo variant="horizontal" className="h-10 w-auto" />
    </Link>
  )
}

export default function Sidebar({ close, mine, account }) {
  const sections = [
    {
      title: "Atención",
      links: [
        ["/pacientes", PawPrint, "Pacientes"],
        ["/clientes", Users, "Clientes"],
      ],
    },
    {
      title: "Turnos",
      links: mine
        ? [
            ["/mis-turnos", CalendarCheck, "Mis turnos"],
            ["/quirofano", Activity, "Quirófano"],
          ]
        : [
            ["/turnos", CalendarDays, "Agenda"],
            ["/quirofano", Activity, "Quirófano"],
            ["/horarios", CalendarClock, "Horarios y consultorios"],
            ["/tv", Monitor, "Sala de espera"],
          ],
    },
    ...(!mine
      ? [
          {
            title: "Caja y catálogo",
            links: [
              ["/caja", Wallet, "Caja y ventas"],
              ["/catalogo", Package, "Catálogo"],
            ],
          },
        ]
      : []),
  ]
  return (
    <aside className="app-sidebar flex h-full w-64 flex-col gap-5 overflow-auto p-4 text-sm text-white">
      <div className="flex items-center justify-between rounded-xl bg-white px-2 py-1.5 text-teal-950">
        <Brand />
        <button type="button" aria-label="Ocultar menú" onClick={close}><PanelLeft size={18} /></button>
      </div>
      <p className="truncate px-2 font-medium text-slate-100" title={account.name}>{account.name}</p>
      <nav aria-label="Módulos" className="grid gap-4">
        {sections.map(section => (
          <section key={section.title} aria-label={section.title} className="grid gap-0.5">
            <h2 className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-teal-200">{section.title}</h2>
            {section.links.map(([path, Icon, title]) => (
              <NavLink key={path} to={path} className={({ isActive }) =>
                "flex items-center gap-2 rounded-md px-3 py-2 font-medium " +
                (isActive ? "bg-teal-300 text-teal-950 shadow-sm" : "text-slate-100 hover:bg-white/10")}>
                <Icon size={17} className="shrink-0"/>{title}
              </NavLink>
            ))}
          </section>
        ))}
        <details className="group text-slate-100">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-md px-3 py-2 font-medium hover:bg-white/10">
            <Ellipsis size={17}/>Otros
            <ChevronDown size={15} className="ml-auto transition-transform group-open:rotate-180"/>
          </summary>
          <Link to={"/c/" + clinic.slug} className="ml-4 flex items-center gap-2 rounded-md px-3 py-2 hover:bg-white/10">
            <Store size={16}/>Página de la clínica
          </Link>
        </details>
      </nav>
      <NavLink to="/configuracion" className={({isActive}) =>
        "mt-auto flex items-center gap-3 rounded-lg px-3 py-2 font-medium " +
        (isActive ? "bg-teal-300 text-teal-950 shadow-sm" : "text-slate-100 hover:bg-white/10")}>
        <Settings size={18}/>Configuración
      </NavLink>
    </aside>
  )
}
