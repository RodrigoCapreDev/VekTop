import React from "react"

export default function HowItWorks() {
  return (
    <section id="como-funciona" className="border-t">
      <div className="max-w-7xl mx-auto px-4 sm:px-gutter-xl py-section flex flex-col gap-gutter-xl">
        <div className="flex flex-col gap-gutter-xs max-w-xl">
          <h2 className="text-display-md">Cómo funciona</h2>
          <p className="text-body-md text-on-surface-variant">
            Implementación directa en tres pasos para que tu equipo opere el mismo día.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-xl items-stretch">
          <div className="h-full p-gutter-xl rounded-md bg-surface-container-low border flex flex-col gap-gutter-sm">
            <span className="font-mono text-mono-sm text-primary">Paso 1</span>
            <h3 className="text-title-md">Configurás tus veterinarios y horarios</h3>
            <p className="text-body-sm text-on-surface-variant text-pretty">
              Definís especialidades, consultorios y franjas de atención por sede en pocos minutos.
            </p>
          </div>
          <div className="h-full p-gutter-xl rounded-md bg-surface-container-low border flex flex-col gap-gutter-sm">
            <span className="font-mono text-mono-sm text-primary">Paso 2</span>
            <h3 className="text-title-md">Cargás turnos en segundos</h3>
            <p className="text-body-sm text-on-surface-variant text-pretty">
              Buscás al cliente o paciente al instante, o usás Alta rápida sin salir de la grilla.
            </p>
          </div>
          <div className="h-full p-gutter-xl rounded-md bg-surface-container-low border flex flex-col gap-gutter-sm">
            <span className="font-mono text-mono-sm text-primary">Paso 3</span>
            <h3 className="text-title-md">VetLine confirma por vos</h3>
            <p className="text-body-sm text-on-surface-variant text-pretty">
              El sistema envía el recordatorio 24 h antes y actualiza el estado del turno automáticamente.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
