import { preloadLink } from "../../sections"
import React, { useLayoutEffect, useRef, useState } from "react"
import { Link, Navigate, Outlet, useLocation } from "react-router-dom"
import AccountMenu from "./AccountMenu"
import { PanelLeft, Settings } from "lucide-react"
import PageSurface from "./PageSurface"
import BrandLogo from "../Brand"
import Sidebar from "./Sidebar"
import GlobalSearch from "./GlobalSearch"
import SectionNav, { resolveSection } from "./SectionNav"

export default function AppLayout({ account, logout }) {
  const { pathname, search } = useLocation()
  const scrollArea = useRef(null)
  useLayoutEffect(() => { scrollArea.current?.scrollTo(0, 0) }, [pathname, search])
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
  if (pathname === "/configuracion" && new URLSearchParams(search).get("seccion") === "cuenta") {
    return <Navigate to="/cuenta" replace/>
  }
  const toggleButton = (
    <button type="button" className={collapsed ? "" : "lg:hidden"} aria-label="Abrir menú"
      onClick={() => { setCollapsed(false); setOpen(!window.matchMedia("(min-width: 64rem)").matches) }}><PanelLeft size={20} /></button>
  )
  return (
    <div className="app-shell flex h-dvh flex-col" onPointerOver={preloadLink} onFocus={preloadLink}
      onKeyDown={e => e.key === "Escape" && setOpen(false)}>
      <header className="flex shrink-0 flex-wrap items-center gap-x-2 border-b bg-white px-3 pt-2 sm:px-5 lg:flex-nowrap lg:gap-x-4 lg:pt-0">
        <Link to="/inicio" onClick={() => setOpen(false)} aria-current={pathname === "/inicio" ? "page" : undefined}
          className="clinic-name group flex max-w-[35vw] shrink-0 items-center gap-2 rounded-md sm:max-w-52 lg:max-w-44 xl:max-w-56"
          aria-label={account.name + ", inicio"} title="Ir al inicio">
          <BrandLogo variant="mark" alt="" className="hidden size-6 sm:block"/>
          <span className="line-clamp-2 break-words text-[13px] font-semibold leading-tight text-slate-800 group-hover:text-teal-800 sm:text-sm">{account.name}</span>
        </Link>
        {section && toggleButton}
        <SectionNav section={section} mine={mine} onNavigate={selectSection}/>
        <GlobalSearch />
        <div className="flex shrink-0 items-center gap-1 border-l pl-1 sm:gap-2 sm:pl-3">
          <Link to="/configuracion" aria-label="Configuración" title="Configuración"
            aria-current={section?.key === "configuracion" ? "page" : undefined}
            onClick={event => selectSection(event, false)}
            className="grid size-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 aria-[current=page]:bg-teal-50 aria-[current=page]:text-teal-800">
            <Settings size={19}/>
          </Link>
          <AccountMenu key={pathname + search} account={account} logout={logout}/>
        </div>
      </header>
      {section && open && <button type="button" aria-label="Cerrar menú" className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div ref={scrollArea} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2 sm:p-3">
        <PageSurface as="div" className="flex shrink-0 p-0! has-[[data-calendar-scroll]]:flex-1">
          {section && <div className={`fixed inset-y-0 left-0 z-50 lg:static lg:z-auto lg:my-4 lg:border-r lg:border-slate-200 ${open ? "block" : "hidden"} ${collapsed ? "lg:hidden" : "lg:block"}`}>
            <Sidebar section={section} onSelect={() => setOpen(false)}
              close={() => { setOpen(false); setCollapsed(true) }} />
          </div>}
          <main className="flex min-w-0 flex-1 flex-col p-4 sm:px-5">
            <React.Suspense fallback={<div role="status" className="h-44 rounded-xl bg-slate-50 motion-safe:animate-pulse">
              <span className="sr-only">Cargando sección</span>
            </div>}>
              <Outlet context={{ mine, toggle: null }} />
            </React.Suspense>
          </main>
        </PageSurface>
      </div>
    </div>
  )
}
