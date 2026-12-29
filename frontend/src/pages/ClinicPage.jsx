import React from "react"
import { Link, useParams } from "react-router-dom"
import { Clock, MapPin, MessageCircle, PawPrint } from "lucide-react"

export default function ClinicPage({ clinic }) {
  const { slug } = useParams()
  return <main className="grid min-h-dvh place-items-center bg-teal-50 p-4">
    <section className="panel grid w-full max-w-lg gap-6">
      <PawPrint className="text-teal-700" size={36}/>
      {slug !== clinic.slug ? <h1>Clínica no encontrada</h1> : <>
        <h1 className="text-3xl font-semibold">{clinic.name}</h1>
        <div className="flex gap-3"><Clock/><div>{clinic.hours.map(h => <p key={h}>{h}</p>)}</div></div>
        <p className="flex gap-3"><MapPin/>{clinic.address}</p>
        {clinic.phone && <p className="text-slate-600">{clinic.phone}</p>}
        <a className="primary" href={"https://wa.me/?text=" + encodeURIComponent("Hola, quisiera consultar por un turno en " + clinic.name + ".")}>
          <MessageCircle size={18}/>Abrir WhatsApp
        </a>
        <small>Clínica de ejemplo. Elegí el destinatario en WhatsApp.</small>
      </>}
      <Link to="/" className="text-center text-sm text-slate-600">vía Vektop</Link>
    </section>
  </main>
}
