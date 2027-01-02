import React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"

const fmt = n => Number(n || 0).toLocaleString("es-AR")

export default function PaginationBar({ page, totalPages, totalCount, pageSize, loading = false, onPageChange }) {
  if (!totalCount || totalPages <= 1) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(totalCount, page * pageSize)

  return (
    <nav aria-label="Paginación" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
      <p className="tabular-nums">
        Mostrando <strong className="font-semibold text-slate-900">{fmt(from)}–{fmt(to)}</strong> de{" "}
        <strong className="font-semibold text-slate-900">{fmt(totalCount)}</strong>
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="secondary py-1.5"
          disabled={loading || page <= 1}
          onClick={() => onPageChange(page - 1)}>
          <ChevronLeft size={16}/>Anterior
        </button>
        <span className="px-2 text-xs font-medium tabular-nums text-slate-700">
          Página {fmt(page)} de {fmt(totalPages)}
        </span>
        <button
          type="button"
          className="secondary py-1.5"
          disabled={loading || page >= totalPages}
          onClick={() => onPageChange(page + 1)}>
          Siguiente<ChevronRight size={16}/>
        </button>
      </div>
    </nav>
  )
}
