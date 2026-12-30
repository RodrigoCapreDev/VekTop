import React from "react"
import { Link, useLocation } from "react-router-dom"
import {
  Activity, Ban, Building2, CalendarCheck, CalendarClock,
  CalendarDays, Landmark, Monitor, Package, PawPrint, Receipt, ShoppingBag,
  Stethoscope, User, Users, Wallet,
} from "lucide-react"

export function resolveSection(pathname, search, { mine, isAdmin }) {
  const params = new URLSearchParams(search)

  if (pathname.startsWith("/pacientes") || pathname.startsWith("/clientes")) {
    return {
      key: "atencion",
      title: "Atención",
      items: [
        { to: "/pacientes", icon: PawPrint, label: "Pacientes", active: pathname.startsWith("/pacientes") },
        { to: "/clientes", icon: Users, label: "Clientes", active: pathname.startsWith("/clientes") },
      ],
    }
  }

  if (
    pathname.startsWith("/turnos") ||
    pathname.startsWith("/mis-turnos") ||
    pathname.startsWith("/consultas") ||
    pathname.startsWith("/quirofano") ||
    pathname.startsWith("/horarios")
  ) {
    return {
      key: "turnos",
      title: "Turnos",
      items: mine
        ? [
            { to: "/mis-turnos", icon: CalendarCheck, label: "Mis turnos", active: pathname.startsWith("/mis-turnos") },
            { to: "/consultas", icon: Stethoscope, label: "Consultas", active: pathname.startsWith("/consultas") },
            { to: "/quirofano", icon: Activity, label: "Quirófano", active: pathname.startsWith("/quirofano") },
          ]
        : [
            { to: "/turnos", icon: CalendarDays, label: "Agenda", active: pathname.startsWith("/turnos") },
            { to: "/consultas", icon: Stethoscope, label: "Consultas", active: pathname.startsWith("/consultas") },
            { to: "/quirofano", icon: Activity, label: "Quirófano", active: pathname.startsWith("/quirofano") },
            { to: "/horarios", icon: CalendarClock, label: "Horarios y consultorios", active: pathname.startsWith("/horarios") },
            { to: "/tv", icon: Monitor, label: "Sala de espera", active: false },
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

export default function SectionNav({ account, mine }) {
  const { pathname, search } = useLocation()
  const section = resolveSection(pathname, search, {
    mine,
    isAdmin: account?.role === "admin",
  })
  if (!section) return null

  return (
    <div className="shrink-0 border-b bg-slate-50/80 px-4 py-2 sm:px-6">
      <div className="flex items-center gap-3 overflow-x-auto">
        <span className="hidden shrink-0 text-xs font-semibold uppercase tracking-wider text-teal-800 md:inline-block">
          {section.title}
        </span>
        <nav aria-label={"Subsecciones de " + section.title}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border bg-white p-1 shadow-xs">
          {section.items.map(({ to, icon: Icon, label, active }) => (
            <Link key={to} to={to} aria-current={active ? "page" : undefined}
              className={
                "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors " +
                (active
                  ? "bg-teal-800 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")
              }>
              <Icon size={15} className="shrink-0"/>
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  )
}
