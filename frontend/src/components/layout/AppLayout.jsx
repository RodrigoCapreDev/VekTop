import React, { useEffect, useState } from "react"
import { Link, Outlet, useLocation } from "react-router-dom"
import { LogOut, PanelLeft } from "lucide-react"
import PageSurface from "./PageSurface"
import Sidebar from "./Sidebar"
import GlobalSearch from "./GlobalSearch"
import SectionNav from "./SectionNav"

export default function AppLayout({ account, logout }) {
  const { pathname } = useLocation()
  const mine = account.role === "veterinarian"
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => setOpen(false), [pathname])
  const toggleButton = (
    <button type="button" className={collapsed ? "" : "lg:hidden"} aria-label="Abrir menú"
      onClick={() => { setCollapsed(false); setOpen(true) }}><PanelLeft size={20} /></button>
  )
  const roleLabel = mine ? "Profesional" : account.role === "admin" ? "Administración" : "Recepción"
  const initials = (account.user || "U")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0])
    .join("")
    .toUpperCase()

  return (
    <div className="app-shell flex h-dvh" onKeyDown={e => e.key === "Escape" && setOpen(false)}>
      {open && <button type="button" aria-label="Cerrar menú" className="fixed inset-0 z-20 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div className={`fixed inset-y-0 z-30 lg:static ${open ? "block" : "hidden"} ${collapsed ? "lg:hidden" : "lg:block"}`}>
        <Sidebar account={account} mine={mine} close={() => { setOpen(false); setCollapsed(true) }} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex shrink-0 items-center gap-3 border-b bg-white shadow-xs px-4 py-2.5 sm:px-6">
          {toggleButton}
          <GlobalSearch />
          <div className="ml-auto flex shrink-0 items-center gap-2.5 border-l pl-3">
            <Link to="/configuracion?seccion=cuenta" aria-label="Mi cuenta" title="Mi cuenta"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800">
              {initials}
            </Link>
            <div className="hidden max-w-44 text-xs leading-tight sm:block">
              <p className="truncate font-semibold text-slate-900" title={account.user}>{account.user}</p>
              <p className="truncate text-slate-600">{roleLabel}</p>
            </div>
            <button type="button" onClick={logout} aria-label="Cerrar sesión" title="Cerrar sesión"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <SectionNav account={account} mine={mine} />
        <PageSurface className="m-2 flex min-h-0 flex-col overflow-auto has-[[data-calendar-scroll]]:grow sm:m-4 xl:m-6">
          <Outlet context={{ mine, toggle: null }} />
        </PageSurface>
      </div>
    </div>
  )
}
