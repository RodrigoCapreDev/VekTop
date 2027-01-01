import React from "react"
import CtaSection from "./CtaSection"
import AgendaPreview from "./AgendaPreview"

export default function Hero({ onDemo }) {
  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-gutter-xl pt-section pb-section flex flex-col items-center gap-gutter-xl">
      <div className="max-w-3xl text-center flex flex-col items-center gap-gutter-lg pt-gutter-lg">
        <h1 className="text-display-lg-mobile md:text-display-lg text-balance">
          Toda tu veterinaria conectada.
        </h1>
        <p className="text-body-lg text-on-surface-variant max-w-2xl text-pretty">
          Coordiná los turnos, consultá la historia de cada paciente y registrá los cobros. Todo tu equipo trabaja con la misma información.
        </p>
        <CtaSection onDemo={onDemo} />
      </div>
      <AgendaPreview onDemo={onDemo} />
    </section>
  )
}
