import React from "react"
import HeaderDropdown from "./HeaderDropdown"
import { clinic } from "../../data/mockData"
import { Link } from "react-router-dom"
import {
  Activity, Ban, ChevronDown, Store, CheckCircle2, Clock3, LayoutList, Building2, CalendarCheck, CalendarClock,
  CalendarDays, Landmark, Monitor, Package, PawPrint, Receipt, ShoppingBag,
  Stethoscope, User, Users, Wallet,
} from "lucide-react"

export function consultationView(params) {
  const view = params.get("vista")
  return ["espera", "atencion", "finalizadas"].includes(view) ? view : "resumen"
}

export function resolveSection(pathname, search, { mine, isAdmin }) {
  const params = new URLSearchParams(search)

  if (pathname.startsWith("/pacientes") || pathname.startsWith("/clientes")) {
    return {
      key: "pacientes",
      title: "Pacientes y clientes",
      items: [
        { to: "/pacientes", icon: PawPrint, label: "Pacientes", active: pathname.startsWith("/pacientes") },
        { to: "/clientes", icon: Users, label: "Clientes", active: pathname.startsWith("/clientes") },
      ],
    }
  }

  if (
    pathname.startsWith("/turnos") ||
    pathname.startsWith("/mis-turnos") ||
    pathname.startsWith("/quirofano") ||
    pathname.startsWith("/horarios")
  ) {
    return {
      key: "turnos",
      title: "Turnos",
      items: mine
        ? [
            { to: "/mis-turnos", icon: CalendarCheck, label: "Mis turnos", active: pathname.startsWith("/mis-turnos") },
            { to: "/quirofano", icon: Activity, label: "Quirófano", active: pathname.startsWith("/quirofano") },
          ]
        : [
            { to: "/turnos", icon: CalendarDays, label: "Agenda", active: pathname.startsWith("/turnos") },
            { to: "/quirofano", icon: Activity, label: "Quirófano", active: pathname.startsWith("/quirofano") },
            { to: "/horarios", icon: CalendarClock, label: "Horarios y consultorios", active: pathname.startsWith("/horarios") },
            { to: "/tv", icon: Monitor, label: "Pantalla de espera", active: false },
          ],
    }
  }

  if (pathname.startsWith("/consultas")) {
    const view = pathname.startsWith("/consultas/") ? "atencion" : consultationView(params)
    return {
      key: "consultas",
      title: "Consultas",
      items: [
        { to: "/consultas", icon: LayoutList, label: "Resumen", active: view === "resumen" },
        { to: "/consultas?vista=espera", icon: Clock3, label: "Sala de espera", active: view === "espera" },
        { to: "/consultas?vista=atencion", icon: Stethoscope, label: "En atención", active: view === "atencion" },
        { to: "/consultas?vista=finalizadas", icon: CheckCircle2, label: "Finalizadas", active: view === "finalizadas" },
      ],
    }
  }

  if (!mine && (pathname.startsWith("/caja") || pathname.startsWith("/catalogo"))) {
    const rawView = params.get("vista")
    const normalized = rawView === "sessions" ? "caja" : rawView
    const validViews = new Set(["caja", "open", "closed", "void", "payments"])
    const view = pathname.startsWith("/caja") ? (validViews.has(normalized) ? normalized : "caja") : ""
    return {
      key: "facturacion",
      title: "Facturación",
      items: [
        { to: "/caja?vista=caja", icon: Landmark, label: "Caja", active: view === "caja" },
        { to: "/caja?vista=open", icon: Receipt, label: "Comandas", active: view === "open" },
        { to: "/caja?vista=closed", icon: ShoppingBag, label: "Ventas", active: view === "closed" },
        { to: "/caja?vista=void", icon: Ban, label: "Anuladas", active: view === "void" },
        { to: "/caja?vista=payments", icon: Wallet, label: "Cobros y señas", active: view === "payments" },
        { to: "/catalogo", icon: Package, label: "Catálogo", active: pathname.startsWith("/catalogo") },
      ],
    }
  }

  if (pathname.startsWith("/configuracion")) {
    const rawSec = params.get("seccion")
    const validSecs = isAdmin
      ? new Set(["cuenta", "clinica", "profesionales", "usuarios"])
      : new Set(["cuenta", "clinica", "profesionales"])
    const sec = validSecs.has(rawSec) ? rawSec : "cuenta"
    return {
      key: "configuracion",
      title: "Configuración",
      items: [
        { to: "/configuracion?seccion=cuenta", icon: User, label: "Mi cuenta", active: sec === "cuenta" },
        { to: "/configuracion?seccion=clinica", icon: Building2, label: "Clínica", active: sec === "clinica" },
        { to: "/configuracion?seccion=profesionales", icon: Stethoscope, label: "Profesionales", active: sec === "profesionales" },
        ...(isAdmin
          ? [{ to: "/configuracion?seccion=usuarios", icon: Users, label: "Usuarios", active: sec === "usuarios" }]
          : []),
      ],
    }
  }

  return null
}

export default function SectionNav({ section, mine, onNavigate }) {
  const sections = [
    { key: "pacientes", to: "/pacientes", icon: PawPrint, label: "Pacientes y clientes" },
    { key: "turnos", to: mine ? "/mis-turnos" : "/turnos", icon: CalendarDays, label: "Turnos" },
    { key: "consultas", to: "/consultas", icon: Stethoscope, label: "Consultas" },
    ...(!mine ? [{ key: "facturacion", to: "/caja?vista=caja", icon: Receipt, label: "Facturación" }] : []),
  ]

  return (
    <nav aria-label="Secciones principales"
      className="order-last flex w-full items-stretch justify-evenly gap-1 self-stretch lg:order-none lg:w-auto lg:shrink-0 lg:gap-2">
      {sections.map(({ key, to, icon: Icon, label }) => (
        <Link key={key} to={to} aria-current={section?.key === key ? "page" : undefined}
          onClick={event => onNavigate(event, section?.key === key)}
          className="inline-flex items-center gap-2 border-b-2 border-transparent py-2 text-xs sm:px-2 sm:text-sm font-medium text-slate-600 transition-colors hover:text-teal-800 aria-[current=page]:border-teal-700 aria-[current=page]:text-teal-800 xl:px-3">
          <Icon size={17} className="hidden sm:block lg:hidden xl:block"/>
          {key === "pacientes" ? <span className="sm:whitespace-nowrap">Pacientes<span className="hidden sm:inline"> y clientes</span></span> : label}
        </Link>
      ))}
      <HeaderDropdown label="Otros"
        triggerClass="flex h-full items-center gap-0.5 border-b-2 border-transparent text-xs font-medium text-slate-600 hover:text-teal-800 aria-expanded:border-teal-700 aria-expanded:text-teal-800 sm:gap-1 sm:px-2 sm:text-sm"
        triggerContent={<>Otros<ChevronDown size={14}/></>}>
        <Link to={"/c/" + clinic.slug} className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm hover:bg-slate-100">
          <Store size={17}/>Página de la clínica
        </Link>
      </HeaderDropdown>
    </nav>
  )
}
