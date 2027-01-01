import React from "react"
import { ArrowRight } from "lucide-react"

export default function CtaSection({ onDemo }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-gutter-md pt-gutter-xs">
      <button onClick={onDemo} type="button" className="inline-flex items-center justify-center gap-gutter-xs px-4 sm:px-gutter-xl py-gutter-md rounded bg-primary text-on-primary hover:bg-secondary transition-colors duration-100 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <span className="text-label-lg">Probar VetLine</span>
        <ArrowRight size={16} aria-hidden="true" />
      </button>
      <a href="#como-funciona" className="inline-flex items-center justify-center px-4 sm:px-gutter-xl py-gutter-md rounded bg-surface-container-low border hover:border-primary transition-colors duration-100 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <span className="text-label-lg">Ver cómo funciona</span>
      </a>
    </div>
  )
}
