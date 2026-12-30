import React, { useRef, useEffect, useState } from "react"
import { X } from "lucide-react"
import { localDay } from "../data/mockData"

export default function PatientForm({ patient = {}, close, submit, owners, lockClient = false }) {
  const ref = useRef(null)
  useEffect(() => { ref.current.showModal() }, [])
  const [ownerId, setOwnerId] = useState(patient.ownerId || "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function save(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    try {
      await submit({ ...patient, ...values, ownerId })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <dialog ref={ref} onClose={close} className="panel m-auto w-[min(94vw,520px)] backdrop:bg-slate-900/30">
    <form className="grid gap-4 text-sm" onSubmit={save}>
      <div className="flex justify-between">
        <h2 className="text-xl font-semibold">{patient.id ? "Editar paciente" : "Nuevo paciente"}</h2>
        <button type="button" aria-label="Cerrar" onClick={close}><X size={18}/></button>
      </div>
      {lockClient && (
        <div className="rounded-lg border bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <span className="font-medium text-slate-500">Cliente asociado:</span>{" "}
          <strong className="text-slate-900">{patient.owner}</strong>
          {patient.phone && <span className="text-slate-500"> · {patient.phone}</span>}
        </div>
      )}
      <label>Nombre<input className="field" name="pet" required pattern=".*\S.*" defaultValue={patient.pet}/></label>
      <div className="grid grid-cols-2 gap-3">
        <label>Especie<select className="field" name="species" defaultValue={patient.species}>{[...new Set(["Perro","Gato",patient.species].filter(Boolean))].map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Raza<input className="field" name="breed" defaultValue={patient.breed}/></label>
        <label>Fecha de nacimiento<input className="field" name="birth" type="date" max={localDay()} defaultValue={patient.birth}/></label>
        <label>Peso de referencia (kg)<input className="field" type="number" min="0.01" step="0.01" name="weight" defaultValue={patient.weight}/></label>
        <label>Sexo<select className="field" name="sex" defaultValue={patient.sex}><option value="">Sin dato</option><option>Macho</option><option>Hembra</option></select></label>
        <label>Castración<select className="field" name="neutered" defaultValue={patient.neutered}><option value="">Sin dato</option><option>Sí</option><option>No</option></select></label>
      </div>
      <label>Alerta<input className="field" name="alert" defaultValue={patient.alert}/></label>
      {!lockClient && owners && !patient.id && <label>Cliente responsable
        <select className="field" value={ownerId} name="ownerId" onChange={e => setOwnerId(e.target.value)}>
          <option value="">Crear nuevo cliente</option>
          {owners.map(o => <option key={o.id} value={o.id}>{o.full_name} · {o.phone}</option>)}
        </select>
      </label>}
      {!lockClient && (!ownerId || patient.id) && <>
      <label>Cliente<input className="field" name="owner" required pattern=".*\S.*" defaultValue={patient.owner}/></label>
      <div className="grid grid-cols-2 gap-3">
        <label>Teléfono<input className="field" name="phone" type="tel" required pattern=".*[0-9].*" defaultValue={patient.phone}/></label>
        <label>DNI / CUIT<input className="field" name="document" defaultValue={patient.ownerDocument} placeholder="Opcional"/></label>
      </div>
      <label>Correo electrónico<input className="field" name="email" type="email" defaultValue={patient.email}/></label>
      {owners && patient.id && <p className="text-xs text-slate-600">Los cambios del cliente se aplican a todas sus mascotas.</p>}
      </>}
      {!owners && <p className="text-xs text-slate-600">Demo local. Usá datos ficticios.</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="primary">{busy ? "Guardando…" : "Guardar paciente"}</button>
    </form>
  </dialog>
}
