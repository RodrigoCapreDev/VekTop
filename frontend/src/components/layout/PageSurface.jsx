import React from "react"

// Las rutas de la clínica heredan esta superficie desde AppLayout.
export default function PageSurface({ as: Element = "main", children, className = "", ...props }) {
  return (
    <Element {...props} className={`page-surface min-w-0 rounded-2xl border bg-white p-4 shadow-sm sm:px-6 sm:py-5 ${className}`}>
      {children}
    </Element>
  )
}
