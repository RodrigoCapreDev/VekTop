import React, { useState } from "react"
import { Menu, X } from "lucide-react"

export default function Navbar({ open }) {
  const [expanded, setExpanded] = useState(false)
  const Icon = expanded ? X : Menu

  return (
    <header className="sticky top-0 z-20 border-b bg-surface text-label-lg" onKeyDown={e => {
      if (e.key === "Escape") setExpanded(false)
    }}>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
        <a href="#" className="flex items-center gap-2 text-title-md" onClick={() => setExpanded(false)}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="20" height="20" rx="5" className="fill-primary-container" />
            <path d="M7.5 8.5L12 16.5L16.5 8.5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="12" cy="8.5" r="1.25" fill="#BEFFF6" />
          </svg>
          VEKTOP
        </a>
        <nav id="nav" aria-label="Navegación principal" onClick={() => setExpanded(false)}
          className={`${expanded ? "flex" : "hidden"} absolute inset-x-0 top-full flex-col items-start gap-6 border-b bg-surface p-6 text-on-surface-variant lg:static lg:flex lg:flex-row lg:border-0 lg:p-0`}>
          <a href="#funcionalidades">Funcionalidades</a>
          <a href="#como-funciona">Cómo funciona</a>
          <button onClick={() => open("Precios")}>Precios</button>
          <button onClick={() => open("Contacto")}>Contacto</button>
          <button className="sm:hidden" onClick={() => open("Iniciar sesión")}>Iniciar sesión</button>
        </nav>
        <div className="flex items-center gap-2">
          <button className="hidden rounded px-3 py-2 text-on-surface-variant hover:bg-surface-container-low sm:block" onClick={() => open("Iniciar sesión")}>Iniciar sesión</button>
          <button className="rounded bg-primary px-3 py-2 text-on-primary hover:bg-secondary sm:px-4" onClick={() => {
            setExpanded(false)
            open("Demo")
          }}>Solicitar demo</button>
          <button className="p-1 lg:hidden" aria-label="Menú" aria-expanded={expanded} aria-controls="nav" onClick={() => setExpanded(!expanded)}>
            <Icon size={21} />
          </button>
        </div>
      </div>
    </header>
  )
}
