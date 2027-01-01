import React, { useEffect, useRef } from "react"
import { X } from "lucide-react"

const messages = {
  Precios: "Los planes todavía no están publicados. Podés probar la agenda sin registrarte.",
  Contacto: "El canal de contacto todavía no está habilitado. Explorá la agenda de ejemplo.",
  Privacidad: "La demo guarda los turnos de prueba en este navegador. Usá datos ficticios.",
}

export default function DemoDialog({ page, open, close }) {
  const dialog = useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  return <dialog ref={dialog} aria-labelledby="title" onClose={close}
    className="panel m-auto w-[min(400px,92vw)] backdrop:bg-slate-900/25">
    <div className="mb-4 flex justify-between">
      <h2 id="title" className="text-lg font-semibold">{page}</h2>
      <button aria-label="Cerrar" onClick={close}><X size={20}/></button>
    </div>
    <p>{messages[page]}</p>
    <button className="primary mt-5" onClick={() => open("Demo")}>Probar VetLine</button>
  </dialog>
}
