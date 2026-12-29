import React from "react"
import CtaSection from "./CtaSection"
import AgendaPreview from "./AgendaPreview"

export default function Hero({ onDemo }) {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-gutter-xl pt-section pb-section flex flex-col items-center gap-gutter-xl">
      <div className="max-w-3xl text-center flex flex-col items-center gap-gutter-lg pt-gutter-lg">
        <h1 className="text-display-lg-mobile md:text-display-lg text-balance">
          Gestión inteligente para clínicas veterinarias
        </h1>
        <p className="text-body-lg text-on-surface-variant max-w-2xl text-pretty">
          Ordená la agenda de tus profesionales sin choques horarios, automatizá recordatorios por WhatsApp 24 horas antes y supervisá todas tus sedes desde una única interfaz técnica.
        </p>
        <CtaSection onDemo={onDemo} />
      </div>
      <AgendaPreview onDemo={onDemo} />
    </section>
  )
}
