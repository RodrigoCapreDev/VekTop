import React, { useState } from "react"
import { Link, useOutletContext } from "react-router-dom"
import { Building2, Check, ArrowRight } from "lucide-react"
import DemoProfile from "../components/DemoProfile"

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
  const { toggle, vet, choose } = useOutletContext()
  return <div className="mx-auto w-full max-w-2xl space-y-5">
    <header className="flex items-center gap-3">{toggle}<h1 className="text-2xl font-semibold">Configuración</h1></header>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-teal-50 p-4 text-sm text-teal-900">
      <p>Demo · Los cambios se guardan en este navegador.</p>
      <Link className="flex items-center gap-2 font-medium" to="/cuenta">Cuenta de clínica <ArrowRight size={15}/></Link>
    </div>
    <ClinicForm clinic={clinic} save={save}/>
    <div className="rounded-xl border p-5"><DemoProfile value={vet} onChange={choose}/></div>
  </div>
}
