import React, { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { X } from "lucide-react"
import { states, vets } from "../../data/mockData"

export default function AppointmentDrawer({ item, items, patients, patientId, reschedule, day, vet, close, submit }) {
  const ref = useRef(null)
  const [quick, setQuick] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])
  const changingStatus = item.id && !reschedule

  function create(e) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    if (changingStatus) return submit({ ...item, status: fields.status })
    const selected = patients.find(p => p.id === (patientId || fields.patient))
    const { pet, owner, species } = quick ? fields : selected
    const [h,m] = fields.start.split(":").map(Number)
    const minutes = time => Number(time.slice(0,2))*60 + Number(time.slice(3))
    const duration = reschedule ? minutes(item.end) - minutes(item.start) : 30
    if (h*60 + m + duration > 1140) return setError("El turno debe terminar antes de las 19 h.")
    const end = new Date(Date.UTC(2000,0,1,h,m+duration)).toISOString().slice(11,16)
    if (!pet.trim() || !owner.trim() || !fields.reason.trim()) return setError("Completá los datos del turno.")
    if (fields.start < "14:00" && end > "13:00") return setError("Hay receso de 13 a 14 h.")
    if (items.some(a => a.id !== item.id && (a.vet === +fields.vet || (!quick && a.patientId === selected.id)) && a.day === fields.day && a.status !== "cancelled" &&
        a.start < end && fields.start < a.end)) return setError("Este horario ya está ocupado.")
    submit({ ...fields, id: item.id || crypto.randomUUID(), patientId: quick ? crypto.randomUUID() : selected.id, pet, owner, species, vet: +fields.vet, end, status: "pending" })
  }

  return <dialog ref={ref} aria-label="Turno" onClose={close}
    className="ml-auto h-dvh max-h-none w-full max-w-md bg-white p-6 text-slate-900 backdrop:bg-slate-900/25">
    <form onSubmit={create} className="grid gap-5 text-sm">
      <div className="flex items-center justify-between border-b pb-4">
        <h2 className="text-xl font-semibold">{reschedule ? "Reprogramar turno" : item.id ? item.pet : "Nuevo turno"}</h2>
        <button type="button" aria-label="Cerrar" onClick={close}><X size={20}/></button>
      </div>
      {changingStatus ? <>
        <p>{item.owner} · {item.reason}</p>
        <p>{vets[item.vet].name} · {item.start}–{item.end}</p>
        <label>Estado<select name="status" className="field" defaultValue={item.status}>
          {Object.entries(states).map(([key,[label]]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <Link className="text-teal-700" to={"/pacientes/" + item.patientId}>Ver perfil de {item.pet}</Link>
        <Link className="text-teal-700" to={"/confirmar/" + item.id}>Ver enlace del tutor</Link>
      </> : <>
        {patientId ? <p>{patients.find(p => p.id === patientId).pet} · {patients.find(p => p.id === patientId).owner}</p> : <>
        <div className="flex justify-between">Tutor y paciente
          <button type="button" className="text-teal-700" onClick={() => setQuick(!quick)}>{quick ? "Elegir existente" : "+ Alta rápida"}</button>
        </div>
        {quick ? <>
          <label>Tutor<input required name="owner" className="field" /></label>
          <label>Paciente<input required name="pet" className="field" /></label>
          <label>Especie<select className="field" name="species"><option>Perro</option><option>Gato</option></select></label>
        </> : <select aria-label="Paciente" name="patient" className="field">
          {patients.map(a => <option value={a.id} key={a.id}>{a.pet} · {a.owner}</option>)}
        </select>}
        </>}
        <label>Profesional<select className="field" name="vet" defaultValue={vet}>
          {vets.map((v,i) => <option value={i} key={i}>{v.name}</option>)}
        </select></label>
        <label>Fecha<input className="field" required type="date" name="day" defaultValue={day}/></label>
        <label>Horario<input className="field" required name="start" type="time" min="08:00" max="18:30" defaultValue={item.start || "11:30"}/></label>
        <label>Motivo de consulta<input required className="field" name="reason" defaultValue={item.reason}/></label>
        <label><input type="checkbox" name="reminder" defaultChecked={reschedule ? !!item.reminder : true}/> Recordatorio 24 h antes (simulado)</label>
      </>}
      <p className="text-xs text-slate-600">Demo local. Usá datos ficticios.</p>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className="secondary" onClick={close}>Cancelar</button>
        <button className="primary">{reschedule ? "Reprogramar" : item.id ? "Guardar cambios" : "Confirmar turno"}</button></div>
    </form>
  </dialog>
}
