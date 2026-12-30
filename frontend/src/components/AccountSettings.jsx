import React, { useEffect, useState } from "react"
import { CalendarDays, UserRound, Users } from "lucide-react"
import { authenticatedRequest as api } from "../useSession"
import { readAgendaPreferences, saveAgendaPreferences } from "../data/agendaPreferences"
import LoadingState from "./LoadingState"

const roles = { admin: "Administración", receptionist: "Recepción", veterinarian: "Profesional" }

export function AccountSettings({ account }) {
  const [preferences, setPreferences] = useState(() => readAgendaPreferences(account.user_id))
  const [error, setError] = useState("")
  function update(key, value) {
    const next = { ...preferences, [key]: value }
    try {
      saveAgendaPreferences(account.user_id, next)
      setPreferences(next)
      setError("")
    } catch {
      setError("No pudimos guardar la preferencia en este navegador.")
    }
  }
  return <div className="space-y-4 text-sm">
    <section className="rounded-xl border bg-white p-5">
      <h2 className="flex items-center gap-2 font-semibold"><UserRound size={18} className="text-teal-700"/>Mi perfil</h2>
      <p className="mt-4 break-words font-semibold">{account.user}</p>
      <p className="break-all text-slate-600">{account.email}</p>
      <p className="mt-2 text-teal-800">{roles[account.role]} · {account.name}</p>
      {account.veterinarian_license && <p className="mt-1">Matrícula {account.veterinarian_license}</p>}
    </section>
    <section className="rounded-xl border bg-white p-5">
      <h2 className="flex items-center gap-2 font-semibold"><CalendarDays size={18} className="text-teal-700"/>Al abrir Agenda</h2>
      <p className="mt-2 mb-4 text-slate-600">Los cambios se guardan automáticamente para tu cuenta en este navegador.</p>
      {[["week","Período","Día","Semana"],["list","Vista","Grilla","Lista"]].map(([key,label,a,b]) =>
        <div key={key} className="flex flex-wrap items-center justify-between gap-2 border-t py-3">
          <span>{label}</span>
          <div role="group" aria-label={label} className="flex rounded-lg bg-slate-100 p-1">
            {[a,b].map((option,i) => <button type="button" key={option} aria-pressed={preferences[key] === !!i}
              className="min-w-20 rounded-md px-3 py-1.5 font-medium aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
              onClick={() => update(key, !!i)}>{option}</button>)}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </section>
  </div>
}

export function UserDirectory({ account }) {
  const [users, setUsers] = useState(null)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [role, setRole] = useState("")
  const [status, setStatus] = useState("")
  useEffect(() => {
    let active = true
    api("clinic/users").then(rows => { if (active) setUsers(rows) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [])
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>
  if (!users) return <LoadingState layout="list">Cargando usuarios…</LoadingState>
  const visible = users.filter(u => (!role || role === u.role) &&
    (!status || status === String(u.is_active)) &&
    (u.full_name + " " + u.email).toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="rounded-xl border bg-white p-5 text-sm">
    <h2 className="flex items-center gap-2 font-semibold"><Users size={18} className="text-teal-700"/>Usuarios de la clínica</h2>
    <div className="my-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
      <input type="search" className="field" aria-label="Buscar usuarios" placeholder="Nombre o correo" value={query} onChange={e => setQuery(e.target.value)}/>
      <select className="field" aria-label="Rol" value={role} onChange={e => setRole(e.target.value)}>
        <option value="">Todos los roles</option>
        {Object.entries(roles).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <select className="field" aria-label="Estado" value={status} onChange={e => setStatus(e.target.value)}>
        <option value="">Todos los estados</option><option value="true">Activos</option><option value="false">Inactivos</option>
      </select>
    </div>
    <p role="status" className="mb-2 text-xs text-slate-600">{visible.length ? visible.length + " de " + users.length + " usuarios" : "Sin coincidencias"}</p>
    <ul>{visible.map(u => <li key={u.id} className="flex flex-wrap items-center gap-3 border-t py-3">
      <div className="mr-auto min-w-0"><p className="break-words font-medium">{u.full_name}{account.user_id === u.id && " (vos)"}</p>
        <p className="break-all text-xs text-slate-600">{u.email}</p></div>
      <span>{roles[u.role]}</span>
      <span className={"rounded-full px-2 py-1 text-xs " + (u.is_active ? "bg-teal-50 text-teal-800" : "bg-slate-100 text-slate-600")}>{u.is_active ? "Activo" : "Inactivo"}</span>
    </li>)}</ul>
  </section>
}
