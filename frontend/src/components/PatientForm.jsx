import DateTimeField from "./DateTimeField"
import ClientFields from "./ClientFields"
import React, { useRef, useEffect, useState } from "react"
import { X } from "lucide-react"
import { localDay } from "../data/mockData"

export function PetFields({ patient = {} }) {
  return <div className="grid gap-5 sm:grid-cols-2 in-[.registration]:2xl:grid-cols-3">
      <label>Nombre<input className="field" name="pet" required pattern=".*\S.*" defaultValue={patient.pet}/></label>
        <label>Especie<select className="field" name="species" defaultValue={patient.species}>{[...new Set(["Perro","Gato",patient.species].filter(Boolean))].map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Raza<input className="field" name="breed" defaultValue={patient.breed}/></label>
        <label>Color del pelaje<input className="field" name="color" maxLength={100} placeholder="Ej. Negro con manchas blancas" defaultValue={patient.color}/></label>
        <label>Fecha de nacimiento<DateTimeField className="field" name="birth" type="date" max={localDay()} defaultValue={patient.birth}/></label>
        <label>Peso de referencia (kg)<input className="field" type="number" min="0.01" step="0.01" name="weight" defaultValue={patient.weight}/></label>
        <label>Sexo<select className="field" name="sex" defaultValue={patient.sex}><option value="">Sin dato</option><option>Macho</option><option>Hembra</option></select></label>
        <label>Castración<select className="field" name="neutered" defaultValue={patient.neutered}><option value="">Sin dato</option><option>Sí</option><option>No</option></select></label>
      <label className="sm:col-span-full in-[.registration]:2xl:col-span-1">Alerta<input className="field" name="alert" placeholder="Opcional" maxLength={255} defaultValue={patient.alert}/></label>
  </div>
}

export default function PatientForm({ patient, close, submit, owners }) {
  const ref = useRef(null)
  useEffect(() => { ref.current.showModal() }, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function save(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    try {
      await submit({ ...patient, ...values })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <dialog ref={ref} onClose={close} className="panel m-auto w-[min(94vw,520px)] backdrop:bg-slate-900/30">
    <form className="grid gap-4 text-sm" onSubmit={save}>
      <div className="flex justify-between">
        <h2 className="text-xl font-semibold">Editar paciente</h2>
        <button type="button" aria-label="Cerrar" onClick={close}><X size={18}/></button>
      </div>
      <PetFields patient={patient}/>
      <ClientFields nameField="owner" client={{ ...patient, full_name: patient.owner, document: patient.ownerDocument }}/>
      {owners && <p className="text-xs text-slate-600">Los cambios del cliente se aplican a todas sus mascotas.</p>}
      {!owners && <p className="text-xs text-slate-600">Demo local. Usá datos ficticios.</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="primary">{busy ? "Guardando…" : "Guardar paciente"}</button>
    </form>
  </dialog>
}
