import React, { useEffect, useRef, useState } from "react"
import { X } from "lucide-react"

const messages = {
  Precios: "Los planes todavía no están publicados. Podés probar la agenda sin registrarte.",
  Contacto: "El canal de contacto todavía no está habilitado. Mientras tanto, explorá la agenda de ejemplo.",
  Privacidad: "Esta demo usa datos ficticios. Los turnos de prueba no se guardan ni se envían.",
  "Iniciar sesión": "El acceso a cuentas todavía no está habilitado. Podés probar la agenda sin iniciar sesión.",
}

export default function DemoDialog({ page, open, close }) {
  const dialog = useRef(null)
  const [time, setTime] = useState("11:30")
  const [confirmed, setConfirmed] = useState(false)
  useEffect(() => { dialog.current.showModal() }, [])

  return (
    <dialog ref={dialog} aria-labelledby="title" onClose={close}
      className="m-auto w-[min(400px,92vw)] rounded-lg border bg-surface-container-low p-6 text-body-md text-on-surface backdrop:bg-black/60">
      <div className="mb-4 flex items-center justify-between">
        <h2 id="title" className="text-headline-md">{page === "Demo" ? "Nuevo turno · Demo" : page}</h2>
        <button aria-label="Cerrar" onClick={() => dialog.current.close()}><X size={20} /></button>
      </div>
      {page !== "Demo" ? (
        <p>{messages[page]}</p>
      ) : confirmed ? (
        <p role="status">Turno de prueba confirmado para Rocco a las {time}. No se guardaron datos.</p>
      ) : (
        <div className="grid gap-4">
          <p>Martín Pereyra · Rocco</p>
          <p className="text-on-surface-variant">Dra. V. Gómez · 29/12/2026 · Sede Palermo</p>
          <label>Horario
            <select className="mt-2 w-full rounded border bg-surface p-2" value={time} onChange={e => setTime(e.target.value)}>
              {["11:30", "12:00", "12:30"].map(hour => <option key={hour}>{hour}</option>)}
            </select>
          </label>
        </div>
      )}
      <button className="mt-5 w-full rounded bg-primary p-3 text-label-lg text-on-primary hover:bg-secondary"
        onClick={() => page !== "Demo" ? open("Demo") : setConfirmed(!confirmed)}>
        {page !== "Demo" ? "Probar Vektop" : confirmed ? "Probar otro turno" : "Confirmar turno"}
      </button>
    </dialog>
  )
}
