import React from "react"
import { Link, NavLink } from "react-router-dom"
import {
  ChevronDown, Ellipsis, PanelLeft,
  Settings, Store,
} from "lucide-react"
import { clinic } from "../../data/mockData"
import BrandLogo from "../Brand"

const navItem = active =>
  "flex min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 font-medium transition-colors " +
  (active
    ? "bg-teal-100/80 text-teal-950 shadow-[inset_3px_0_0_var(--color-teal-700)] [&_svg]:text-teal-800"
    : "text-slate-800 hover:bg-slate-100 hover:text-teal-900 [&_svg]:text-teal-700")

export function Brand() {
  return (
    <Link to="/" className="inline-flex items-center rounded-md">
      <BrandLogo variant="horizontal" className="h-8 w-auto" />
    </Link>
  )
}

export default function Sidebar({ close, section, account, onSelect }) {
  return (
    <aside className="flex h-full w-52 flex-col gap-4 overflow-y-auto border-r bg-white px-3 py-3 text-sm text-slate-800">
      <div className="flex items-center justify-between px-2 text-slate-500">
        <Brand />
        <button type="button" aria-label="Ocultar menú" onClick={close}><PanelLeft size={18} /></button>
      </div>
      <p className="truncate border-b border-slate-200 px-2 pb-3 font-semibold text-slate-800" title={account.name}>{account.name}</p>
      {section && <nav aria-label={"Subsecciones de " + section.title} className="grid min-w-0 gap-1">
        <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{section.title}</p>
        {section.items.map(({ to, icon: Icon, label, active }) => (
          <Link key={to} to={to} aria-current={active ? "page" : undefined}
            onClick={onSelect} className={navItem(active)}>
            <Icon size={18} className="shrink-0"/>
            <span className={active ? "font-semibold" : ""}>{label}</span>
          </Link>
        ))}
      </nav>}
      <div className="mt-auto grid gap-1 border-t border-slate-200 pt-3">
        <details className="group">
          <summary className={navItem(false) + " cursor-pointer list-none"}>
            <Ellipsis size={18}/>Otros
            <ChevronDown size={15} className="ml-auto transition-transform group-open:rotate-180"/>
          </summary>
          <Link to={"/c/" + clinic.slug} className="flex items-center gap-2 rounded-md px-2 py-2 hover:bg-slate-100">
            <Store size={16}/>Página de la clínica
          </Link>
        </details>
        {section?.key !== "configuracion" && <NavLink onClick={onSelect} to="/configuracion" className={navItem(false)}>
          <Settings size={18}/>Configuración
        </NavLink>}
      </div>
    </aside>
  )
}
