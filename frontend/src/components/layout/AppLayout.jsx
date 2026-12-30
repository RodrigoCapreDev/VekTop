import React, { useEffect, useState } from "react"
import { Outlet, useLocation } from "react-router-dom"
import { PanelLeft } from "lucide-react"
import Sidebar from "./Sidebar"
import GlobalSearch from "./GlobalSearch"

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
  return (
    <div className="flex h-dvh" onKeyDown={e => e.key === "Escape" && setOpen(false)}>
      {open && <button type="button" aria-label="Cerrar menú" className="fixed inset-0 z-20 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)} />}
      <div className={`fixed inset-y-0 z-30 lg:static ${open ? "block" : "hidden"} ${collapsed ? "lg:hidden" : "lg:block"}`}>
        <Sidebar account={account} mine={mine} logout={logout} close={() => { setOpen(false); setCollapsed(true) }} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-3 border-b bg-white px-4 py-2.5 sm:px-6">
          {toggleButton}
          <GlobalSearch />
        </div>
        <main className="flex min-w-0 flex-1 flex-col overflow-auto p-4 sm:p-6">
          <Outlet context={{ mine, toggle: null }} />
        </main>
      </div>
    </div>
  )
}
