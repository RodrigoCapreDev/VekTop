import React from "react"
import HeaderDropdown from "./HeaderDropdown"
import { Link } from "react-router-dom"
import { ChevronDown, LogOut, UserRound } from "lucide-react"

const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm hover:bg-slate-100"

export default function AccountMenu({ account, logout }) {
  const role = account.role === "veterinarian" ? "Profesional" : account.role === "admin" ? "Administración" : "Recepción"
  const initials = (account.user || "U").trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()

  return <HeaderDropdown label="Menú de cuenta"
    triggerClass="flex items-center gap-2 rounded-lg p-1 text-left hover:bg-slate-50 aria-expanded:bg-slate-100"
    triggerContent={<>
      <span className="grid size-8 place-items-center rounded-full bg-teal-700 text-xs font-semibold text-white">{initials}</span>
      <span className="hidden max-w-36 text-xs leading-tight sm:block lg:hidden xl:block">
        <span className="block truncate font-semibold text-slate-900">{account.user}</span>
        <span className="block text-slate-600">{role}</span>
      </span>
      <ChevronDown size={15} className="hidden text-slate-500 sm:block"/>
    </>}>
      <div className="mb-1 border-b px-3 py-2 text-sm">
        <p className="truncate font-semibold">{account.user}</p>
        <p className="truncate text-xs text-slate-600">{account.name}</p>
      </div>
      <Link to="/configuracion?seccion=cuenta" className={item}><UserRound size={17}/>Mi cuenta</Link>
      <div className="mt-1 border-t pt-1">
        <button type="button" className={item + " text-rose-700"} onClick={logout}><LogOut size={17}/>Cerrar sesión</button>
      </div>
  </HeaderDropdown>
}
