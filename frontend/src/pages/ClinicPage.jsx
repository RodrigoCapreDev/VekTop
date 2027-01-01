import { siteLink } from "../domains"
import PageSurface from "../components/layout/PageSurface"
import React from "react"
import { useParams } from "react-router-dom"
import { Clock, MapPin, MessageCircle, PawPrint } from "lucide-react"
import BrandLogo from "../components/Brand"

export default function ClinicPage({ clinic }) {
  const { slug } = useParams()
  return <main className="grid min-h-dvh place-items-center bg-teal-50 p-4">
    <PageSurface as="section" className="text-slate-900 grid w-full max-w-lg gap-6">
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
      <a href={siteLink("web", "/")} className="mx-auto inline-flex items-center justify-center gap-2 text-sm text-slate-600 hover:text-slate-900">
        <BrandLogo variant="mark" alt="" className="size-5" />
        vía VetLine
      </a>
    </PageSurface>
  </main>
}
