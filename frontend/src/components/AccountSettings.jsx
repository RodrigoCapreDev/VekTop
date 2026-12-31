import React, { useState } from "react"
import { CalendarDays, UserRound } from "lucide-react"
import { roles } from "./UserDirectory"
import { readAgendaPreferences, saveAgendaPreferences } from "../data/agendaPreferences"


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
  return <div className="grid gap-5 text-sm lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
    <h1 className="border-b pb-4 text-2xl font-semibold tracking-tight lg:col-span-2">Mi cuenta</h1>
    <section className="min-w-0">
      <h2 className="flex items-center gap-2 font-semibold"><UserRound size={18} className="text-teal-700"/>Mi perfil</h2>
      <p className="mt-6 break-words text-xl font-semibold">{account.user}</p>
      <p className="break-all text-slate-600">{account.email}</p>
      <p className="mt-4 inline-flex rounded-lg bg-teal-100 px-3 py-2 font-medium text-teal-900">{roles[account.role]} · {account.name}</p>
      {account.veterinarian_license && <p className="mt-1">Matrícula {account.veterinarian_license}</p>}
    </section>
    <section className="min-w-0 border-t pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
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
