import React, { useRef, useEffect } from "react"
import { X } from "lucide-react"
import { localDay } from "../data/mockData"

export default function PatientForm({ patient = {}, close, submit }) {
  const ref = useRef(null)
  useEffect(() => { ref.current.showModal() }, [])
  function save(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    submit({ ...patient, ...values, pet: values.pet.trim(), owner: values.owner.trim() })
  }
  return <dialog ref={ref} onClose={close} className="panel m-auto w-[min(94vw,520px)] backdrop:bg-slate-900/30">
    <form className="grid gap-4 text-sm" onSubmit={save}>
      <div className="flex justify-between">
        <h2 className="text-xl font-semibold">{patient.id ? "Editar paciente" : "Nuevo paciente"}</h2>
        <button type="button" aria-label="Cerrar" onClick={close}><X size={18}/></button>
      </div>
      <label>Nombre<input className="field" name="pet" required pattern=".*\S.*" defaultValue={patient.pet}/></label>
      <div className="grid grid-cols-2 gap-3">
        <label>Especie<select className="field" name="species" defaultValue={patient.species}><option>Perro</option><option>Gato</option></select></label>
        <label>Raza<input className="field" name="breed" defaultValue={patient.breed}/></label>
        <label>Fecha de nacimiento<input className="field" name="birth" type="date" max={localDay()} defaultValue={patient.birth}/></label>
        <label>Peso en kg<input className="field" type="number" min="0.01" step="0.01" name="weight" defaultValue={patient.weight}/></label>
        <label>Sexo<select className="field" name="sex" defaultValue={patient.sex}><option value="">Sin dato</option><option>Macho</option><option>Hembra</option></select></label>
        <label>Castración<select className="field" name="neutered" defaultValue={patient.neutered}><option value="">Sin dato</option><option>Sí</option><option>No</option></select></label>
      </div>
      <label>Alerta<input className="field" name="alert" defaultValue={patient.alert}/></label>
      <label>Tutor<input className="field" name="owner" required pattern=".*\S.*" defaultValue={patient.owner}/></label>
      <label>Teléfono<input className="field" name="phone" type="tel" required pattern=".*[0-9].*" defaultValue={patient.phone}/></label>
      <label>Correo electrónico<input className="field" name="email" type="email" defaultValue={patient.email}/></label>
      <p className="text-xs text-slate-600">Demo local. Usá datos ficticios.</p>
      <button className="primary">Guardar paciente</button>
    </form>
  </dialog>
}
