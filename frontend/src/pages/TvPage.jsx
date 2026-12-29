import React, { useEffect, useState } from "react"
import { Maximize } from "lucide-react"
import { clinic, localDay, vets } from "../data/mockData"

export default function TvPage({ items }) {
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000)
    return () => clearInterval(timer)
  }, [])
  const waiting = items.filter(a => a.day === localDay() && a.status === "waiting").sort((a,b) => a.start.localeCompare(b.start))
  return <main className="min-h-dvh p-[4vw] text-2xl md:text-4xl">
    <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-6 font-semibold">
      {clinic.name}
      <time>{now.toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Argentina/Buenos_Aires"})}</time>
      {document.fullscreenEnabled && <button aria-label="Pantalla completa" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()}><Maximize/></button>}
    </header>
    <h1 className="my-10 text-4xl font-semibold text-teal-800 md:text-6xl">Sala de espera</h1>
    {!waiting.length && <p>No hay pacientes en espera.</p>}
    {waiting.map(a => <div key={a.id} className="mb-4 grid gap-4 rounded-xl bg-teal-50 p-6 md:grid-cols-3">
      <strong>{a.pet}</strong><span>{vets[a.vet].room}</span><span>{a.start} h</span>
    </div>)}
  </main>
}
