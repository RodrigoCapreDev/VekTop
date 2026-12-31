import React, { useLayoutEffect, useRef, useState } from "react"
import { Link, Outlet, useLocation } from "react-router-dom"
import { LogOut, PanelLeft } from "lucide-react"
import PageSurface from "./PageSurface"
import BrandLogo from "../Brand"
import Sidebar from "./Sidebar"
import GlobalSearch from "./GlobalSearch"
import SectionNav, { resolveSection } from "./SectionNav"

export default function AppLayout({ account, logout }) {
  const { pathname, search } = useLocation()
  const scrollArea = useRef(null)
  useLayoutEffect(() => { scrollArea.current.scrollTop = 0 }, [pathname, search])
  const mine = account.role === "veterinarian"
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const section = resolveSection(pathname, search, { mine, isAdmin: account.role === "admin" })
  function selectSection(event, current) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    const mobile = !window.matchMedia("(min-width: 64rem)").matches
    if (current && (mobile || collapsed)) event.preventDefault()
    setCollapsed(false)
    setOpen(mobile)
  }
  const toggleButton = (
    <button type="button" className={collapsed ? "" : "lg:hidden"} aria-label="Abrir menú"
      onClick={() => { setCollapsed(false); setOpen(!window.matchMedia("(min-width: 64rem)").matches) }}><PanelLeft size={20} /></button>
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
    <div className="app-shell flex h-dvh flex-col" onKeyDown={e => e.key === "Escape" && setOpen(false)}>
      <header className="flex shrink-0 flex-wrap items-center gap-x-2 border-b bg-white px-3 pt-2 sm:px-5 lg:flex-nowrap lg:gap-x-4 lg:pt-0">
        <Link to="/" className="shrink-0 rounded-md" aria-label="Vektop, inicio">
          <BrandLogo variant="horizontal" className="hidden h-8 w-auto sm:block"/>
          <BrandLogo variant="mark" className="size-8 sm:hidden"/>
        </Link>
        {toggleButton}
        <SectionNav section={section} mine={mine} onNavigate={selectSection}/>
        <GlobalSearch />
        <div className="flex shrink-0 items-center gap-2.5 border-l pl-3">
          <Link to="/configuracion?seccion=cuenta" aria-label="Mi cuenta" title="Mi cuenta"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800">
            {initials}
          </Link>
          <div className="hidden max-w-36 text-xs leading-tight sm:block lg:hidden xl:block">
            <p className="truncate font-semibold text-slate-900" title={account.user}>{account.user}</p>
            <p className="truncate text-slate-600">{roleLabel}</p>
          </div>
          <button type="button" onClick={logout} aria-label="Cerrar sesión" title="Cerrar sesión"
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
            <LogOut size={17} />
          </button>
        </div>
      </header>
      {open && <button type="button" aria-label="Cerrar menú" className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div ref={scrollArea} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2 sm:p-3">
        <PageSurface as="div" className="flex shrink-0 p-0! has-[[data-calendar-scroll]]:flex-1">
          <div className={`fixed inset-y-0 left-0 z-50 lg:static lg:z-auto lg:my-4 lg:border-r lg:border-slate-200 ${open ? "block" : "hidden"} ${collapsed ? "lg:hidden" : "lg:block"}`}>
            <Sidebar account={account} section={section} onSelect={() => setOpen(false)}
              close={() => { setOpen(false); setCollapsed(true) }} />
          </div>
          <main className="flex min-w-0 flex-1 flex-col p-4 sm:px-5">
            <Outlet context={{ mine, toggle: null }} />
          </main>
        </PageSurface>
      </div>
    </div>
  )
}
