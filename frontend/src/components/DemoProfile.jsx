import React from "react"
import { vets } from "../data/mockData"

export function readProfile() {
  const saved = localStorage.getItem("rememberDemo") === "yes"
    ? localStorage.getItem("demoProfile") : sessionStorage.getItem("demoProfile")
  return saved && vets[Number(saved)] ? Number(saved) : -1
}

export function agendaPath(profile) {
  return profile === -1 ? "/agenda" : "/mis-turnos"
}

export default function DemoProfile({ value, onChange }) {
  return <label className="grid gap-1 text-xs font-medium text-slate-600">
    Perfil de demo
    <select className="field text-slate-900" value={value} onChange={e => onChange(Number(e.target.value))}>
      <option value={-1}>Recepción · Camila</option>
      {vets.map((v,i) => <option key={v.name} value={i}>{v.name}</option>)}
    </select>
  </label>
}
