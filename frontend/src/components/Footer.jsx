import React from "react"

export default function Footer({ open }) {
  return (
    <footer id="contacto" className="border-t bg-surface-container-lowest">
      <div className="max-w-7xl mx-auto px-4 sm:px-gutter-xl py-gutter-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-lg">
        <div className="flex items-center gap-gutter-md">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
            <rect x="2" y="2" width="20" height="20" rx="5" className="fill-primary-container"></rect>
            <path d="M7.5 8.5L12 16.5L16.5 8.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"></path>
          </svg>
          <span className="text-title-sm">VEKTOP</span>
          <span className="text-body-sm text-on-surface-variant">Vet Knowledge Top · Argentina</span>
        </div>
        <nav aria-label="Enlaces legales y de producto" className="flex flex-wrap items-center gap-gutter-lg text-label-md text-on-surface-variant">
          <a href="#funcionalidades" className="text-label-md text-on-surface-variant hover:text-on-surface">
            <span>Funcionalidades</span>
          </a>
          <a href="#como-funciona" className="text-label-md text-on-surface-variant hover:text-on-surface">
            <span>Cómo funciona</span>
          </a>
          <button onClick={() => open("Precios")}>Precios</button>
          <button onClick={() => open("Privacidad")}>Privacidad</button>
          <button onClick={() => open("Contacto")}>Contacto</button>
        </nav>
      </div>
    </footer>
  )
}
