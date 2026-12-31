import React, { useEffect, useId, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { ChevronDown, LogOut, Store, UserRound } from "lucide-react"
import { clinic } from "../../data/mockData"

const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm hover:bg-slate-100"

export default function AccountMenu({ account, logout }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const trigger = useRef(null)
  const id = useId()
  const role = account.role === "veterinarian" ? "Profesional" : account.role === "admin" ? "Administración" : "Recepción"
  const initials = (account.user || "U").trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()

  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener("pointerdown", dismiss)
    document.addEventListener("focusin", dismiss)
    return () => {
      document.removeEventListener("pointerdown", dismiss)
      document.removeEventListener("focusin", dismiss)
    }
  }, [open])

  return <div className="relative" ref={root} onKeyDown={event => {
    if (event.key === "Escape" && open) {
      setOpen(false)
      trigger.current.focus()
    }
  }}>
    <button type="button" ref={trigger} aria-label="Menú de cuenta" aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(!open)}
      className="flex items-center gap-2 rounded-lg p-1 text-left hover:bg-slate-50 aria-expanded:bg-slate-100">
      <span className="grid size-8 place-items-center rounded-full bg-teal-700 text-xs font-semibold text-white">{initials}</span>
      <span className="hidden max-w-36 text-xs leading-tight sm:block lg:hidden xl:block">
        <span className="block truncate font-semibold text-slate-900">{account.user}</span>
        <span className="block text-slate-600">{role}</span>
      </span>
      <ChevronDown size={15} className="hidden text-slate-500 sm:block"/>
    </button>
    <div id={id} hidden={!open} className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border bg-white p-1.5 text-slate-800 shadow-lg">
      <div className="mb-1 border-b px-3 py-2 text-sm">
        <p className="truncate font-semibold">{account.user}</p>
        <p className="truncate text-xs text-slate-600">{account.name}</p>
      </div>
      <Link to="/configuracion?seccion=cuenta" className={item} onClick={() => setOpen(false)}><UserRound size={17}/>Mi cuenta</Link>
      <Link to={"/c/" + clinic.slug} className={item}><Store size={17}/>Página de la clínica</Link>
      <div className="mt-1 border-t pt-1">
        <button type="button" className={item + " text-rose-700"} onClick={logout}><LogOut size={17}/>Cerrar sesión</button>
      </div>
    </div>
  </div>
}
