import React from "react"
import { createRoot } from "react-dom/client"
import "./style.css"

createRoot(document.getElementById("root")).render(
  <main className="grid min-h-screen place-items-center bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-white">
    <section>
      <p className="text-sm font-semibold text-teal-700 dark:text-teal-400">Vet Knowledge Top</p>
      <h1 className="my-2 text-5xl font-bold tracking-tight">Vektop</h1>
      <p>Recepción y agenda · Entorno local</p>
    </section>
  </main>
)
