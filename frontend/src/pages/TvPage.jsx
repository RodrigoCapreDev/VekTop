import React, { useEffect, useState } from "react"
import { Maximize } from "lucide-react"
import { localDay } from "../data/mockData"
import { authenticatedRequest as api } from "../useSession"
import WaitTimer, { OverbookingBadge } from "../components/appointments/WaitTimer"

export default function TvPage({ clinic }) {
  const [now, setNow] = useState(new Date())
  const [waiting, setWaiting] = useState([])
  const [error, setError] = useState("")

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    function load() {
      api("appointments?date=" + localDay() + "&status=waiting")
        .then(rows => {
          if (active) {
            setWaiting(rows)
            setError("")
          }
        })
        .catch(() => {
          if (active) setError("Iniciá sesión en esta pantalla para ver la sala de espera en vivo.")
        })
    }
    load()
    const poll = setInterval(load, 15000)
    return () => {
      active = false
      clearInterval(poll)
    }
  }, [])

  return (
    <main className="min-h-dvh p-[4vw] text-2xl md:text-4xl">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b pb-6 font-semibold">
        <span>{clinic.name}</span>
        <time>{now.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })}</time>
        {document.fullscreenEnabled && (
          <button type="button" aria-label="Pantalla completa"
            onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()}>
            <Maximize/>
          </button>
        )}
      </header>
      <h1 className="my-10 text-4xl font-semibold text-teal-800 md:text-6xl">Sala de espera</h1>
      {error && <p role="alert" className="text-xl text-slate-600">{error}</p>}
      {!error && !waiting.length && <p className="text-slate-600">No hay pacientes en espera.</p>}
      {waiting.map(a => (
        <div key={a.id} className="mb-4 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-teal-50 p-6">
          <div className="flex flex-wrap items-center gap-3">
            <strong>{a.pet_name}</strong>
            {a.is_overbooking && <OverbookingBadge large/>}
          </div>
          <span className="text-slate-700">{a.room_name}</span>
          <div className="flex flex-wrap items-center gap-3">
            {a.encounter_status === "open" ? (
              <span className="rounded-full bg-teal-700 px-3.5 py-1.5 text-lg font-semibold text-white md:text-2xl">
                En consultorio
              </span>
            ) : (
              a.waiting_since && <WaitTimer since={a.waiting_since} large/>
            )}
            <span className="tabular-nums text-slate-600">{a.start_local} h</span>
          </div>
        </div>
      ))}
    </main>
  )
}
