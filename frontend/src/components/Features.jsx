import React from "react"
import { Columns3, Send, Building2 } from "lucide-react"

export default function Features() {
  return (
    <section id="funcionalidades" className="border-t bg-surface-container-low">
      <div className="max-w-7xl mx-auto px-4 sm:px-gutter-xl py-section">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-xl items-stretch">
          <article className="h-full p-gutter-xl rounded-md bg-surface border flex flex-col gap-gutter-md">
            <div className="w-9 h-9 rounded bg-secondary-container text-on-secondary-container flex items-center justify-center">
              <Columns3 size={16} aria-hidden="true" />
            </div>
            <h2 className="text-headline-md">Agenda sin choques</h2>
            <p className="text-body-md text-on-surface-variant text-pretty">
              Columnas simultáneas por veterinario y consultorio con estados en tiempo real para evitar superposiciones en recepción.
            </p>
          </article>
          <article className="h-full p-gutter-xl rounded-md bg-surface border flex flex-col gap-gutter-md">
            <div className="w-9 h-9 rounded bg-secondary-container text-on-secondary-container flex items-center justify-center">
              <Send size={16} aria-hidden="true" />
            </div>
            <h2 className="text-headline-md">Recordatorios automáticos 24h</h2>
            <p className="text-body-md text-on-surface-variant text-pretty">
              Confirmación automática por WhatsApp 24 horas antes de cada consulta para reducir ausentismos sin llamadas manuales.
            </p>
          </article>
          <article className="h-full p-gutter-xl rounded-md bg-surface border flex flex-col gap-gutter-md">
            <div className="w-9 h-9 rounded bg-secondary-container text-on-secondary-container flex items-center justify-center">
              <Building2 size={16} aria-hidden="true" />
            </div>
            <h2 className="text-headline-md">Control multi-sucursal</h2>
            <p className="text-body-md text-on-surface-variant text-pretty">
              Cambiá de sede desde la barra lateral con historiales unificados de clientes y pacientes en toda tu red clínica.
            </p>
          </article>
        </div>
      </div>
    </section>
  )
}
