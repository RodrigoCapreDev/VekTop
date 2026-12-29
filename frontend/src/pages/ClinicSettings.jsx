import React, { useState } from "react"
import { useOutletContext } from "react-router-dom"
import { Building2, Check } from "lucide-react"

export function ClinicForm({ clinic, save, readOnly = false }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState("")
  async function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    try {
      await save(data)
      setResult("Cambios guardados")
    } catch (err) {
      setResult(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <form onSubmit={submit} onChange={() => setResult("")} className="grid gap-4 rounded-xl border bg-white p-5 text-sm">
    <h2 className="flex items-center gap-2 font-semibold"><Building2 className="text-teal-700" size={18}/>Datos de la clínica</h2>
    <label>Nombre<input className="field" name="name" required maxLength={160} readOnly={readOnly} defaultValue={clinic.name}/></label>
    <label>Dirección<input className="field" name="address" required maxLength={255} readOnly={readOnly} defaultValue={clinic.address}/></label>
    <label>Teléfono<input className="field" name="phone" type="tel" required maxLength={40} readOnly={readOnly} defaultValue={clinic.phone}/></label>
    {readOnly ? <p>Solo administración puede editar estos datos.</p> :
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <span role="status" className="text-xs text-slate-600">{result}</span>
        <button className="primary" disabled={busy}><Check size={16}/>{busy ? "Guardando…" : "Guardar cambios"}</button>
      </div>}
  </form>
}

export default function ClinicSettings({ clinic, save }) {
  const { toggle } = useOutletContext()
  return <div className="mx-auto w-full max-w-2xl space-y-5">
    <header className="flex items-center gap-3">{toggle}<h1 className="text-2xl font-semibold">Configuración</h1></header>
    <ClinicForm clinic={clinic} save={save} readOnly={clinic.role !== "admin"}/>
  </div>
}
