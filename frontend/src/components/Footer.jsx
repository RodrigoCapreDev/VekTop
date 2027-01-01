import React from "react"
import BrandLogo from "./Brand"

export default function Footer({ open }) {
  return (
    <footer id="contacto" className="border-t bg-surface-container-lowest">
      <div className="max-w-7xl mx-auto px-4 sm:px-gutter-xl py-gutter-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-gutter-lg">
        <div className="flex flex-wrap items-center gap-gutter-md">
          <BrandLogo variant="horizontal" lazy className="h-8 w-auto" />
          <span className="text-body-sm text-on-surface-variant">Toda tu veterinaria conectada.</span>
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
