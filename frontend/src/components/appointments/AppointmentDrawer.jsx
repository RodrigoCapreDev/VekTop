import React, { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { X } from "lucide-react"
import { states, vets } from "../../data/mockData"

export default function AppointmentDrawer({ item, items, day, vet, close, submit }) {
  const ref = useRef(null)
  const [quick, setQuick] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])
  const patients = [...new Map(items.map(a => [a.owner + "|" + a.pet, a])).values()]

  function create(e) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    if (item.id) return submit({ ...item, status: fields.status })
    const { pet, owner, species } = quick ? fields : patients[fields.patient]
    const [h,m] = fields.start.split(":").map(Number)
    const end = new Date(Date.UTC(2000,0,1,h,m+30)).toISOString().slice(11,16)
    if (!pet.trim() || !owner.trim() || !fields.reason.trim()) return setError("Completá los datos del turno.")
    if (fields.start < "14:00" && end > "13:00") return setError("Hay receso de 13 a 14 h.")
    if (items.some(a => a.vet === +fields.vet && a.day === fields.day && a.status !== "cancelled" &&
        a.start < end && fields.start < a.end)) return setError("Este horario ya está ocupado.")
    submit({ ...fields, id: crypto.randomUUID(), pet, owner, species, vet: +fields.vet, end, status: "pending" })
  }

  return <dialog ref={ref} aria-label="Turno" onClose={close}
    className="ml-auto h-dvh max-h-none w-full max-w-md bg-white p-6 text-slate-900 backdrop:bg-slate-900/25">
    <form onSubmit={create} className="grid gap-5 text-sm">
      <div className="flex items-center justify-between border-b pb-4">
        <h2 className="text-xl font-semibold">{item.id ? item.pet : "Nuevo turno"}</h2>
        <button type="button" aria-label="Cerrar" onClick={close}><X size={20}/></button>
      </div>
      {item.id ? <>
        <p>{item.owner} · {item.reason}</p>
        <p>{vets[item.vet].name} · {item.start}–{item.end}</p>
        <label>Estado<select name="status" className="field" defaultValue={item.status}>
          {Object.entries(states).map(([key,[label]]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <Link className="text-teal-700" to={"/confirmar/" + item.id}>Ver enlace del tutor</Link>
      </> : <>
        <div className="flex justify-between">Tutor y paciente
          <button type="button" className="text-teal-700" onClick={() => setQuick(!quick)}>{quick ? "Elegir existente" : "+ Alta rápida"}</button>
        </div>
        {quick ? <>
          <label>Tutor<input required name="owner" className="field" /></label>
          <label>Paciente<input required name="pet" className="field" /></label>
          <label>Especie<select className="field" name="species"><option>Perro</option><option>Gato</option></select></label>
        </> : <select aria-label="Paciente" name="patient" className="field">
          {patients.map((a,i) => <option value={i} key={i}>{a.pet} · {a.owner}</option>)}
        </select>}
        <label>Profesional<select className="field" name="vet" defaultValue={vet}>
          {vets.map((v,i) => <option value={i} key={i}>{v.name}</option>)}
        </select></label>
        <label>Fecha<input className="field" required type="date" name="day" defaultValue={day}/></label>
        <label>Horario · 30 minutos<input className="field" required name="start" type="time" min="08:00" max="18:30" defaultValue="11:30"/></label>
        <label>Motivo de consulta<input required className="field" name="reason"/></label>
        <label><input type="checkbox" name="reminder" defaultChecked/> Recordatorio 24 h antes (simulado)</label>
      </>}
      <p className="text-xs text-slate-600">Demo local. Usá datos ficticios.</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className="secondary" onClick={close}>Cancelar</button>
        <button className="primary">{item.id ? "Guardar cambios" : "Confirmar turno"}</button></div>
    </form>
  </dialog>
}
