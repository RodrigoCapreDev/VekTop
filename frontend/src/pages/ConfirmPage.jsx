import PageSurface from "../components/layout/PageSurface"
import React from "react"
import { useParams } from "react-router-dom"
import { formatDay, vets } from "../data/mockData"
import AppointmentCard from "../components/appointments/AppointmentCard"

export default function ConfirmPage({ items, save, clinic }) {
  const { token } = useParams()
  const item = items.find(a => a.id === token)
  return <main className="grid min-h-dvh place-items-center bg-slate-50 p-4">
    <PageSurface as="section" className="text-slate-900 grid w-full max-w-md gap-5">
      <p className="text-sm font-medium text-teal-700">{clinic.name}</p>
      {!item ? <h1>Este enlace de turno no es válido.</h1> : <>
        <h1 className="text-2xl font-semibold">Turno de {item.pet}</h1>
        <p className="capitalize">{formatDay(item.day)}</p>
        <AppointmentCard item={item}/>
        <p className="text-sm text-slate-600">{vets[item.vet].name}<br/>{clinic.address}</p>
        {item.status === "pending" && <button className="primary" onClick={() => save({...item,status:"confirmed"})}>Confirmar turno</button>}
        {["pending","confirmed"].includes(item.status) &&
          <button className="secondary text-red-700" onClick={() => {
            if (window.confirm("¿Querés cancelar el turno de " + item.pet + "?")) save({...item,status:"cancelled"})
          }}>Cancelar turno</button>}
      </>}
      <small className="text-slate-600">Demostración · Sin envíos reales</small>
    </PageSurface>
  </main>
}
