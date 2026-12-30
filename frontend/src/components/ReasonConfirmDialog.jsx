import React, { useEffect, useId, useRef, useState } from "react"
import { AlertTriangle, RotateCcw, X } from "lucide-react"

export default function ReasonConfirmDialog({
  title,
  summary = "",
  description = "",
  label = "Motivo (obligatorio)",
  placeholder = "Ej. Error en el medio de pago o ajuste de caja.",
  confirmLabel = "Confirmar",
  icon = "warning",
  onConfirm,
  close,
}) {
  const ref = useRef(null)
  const idPrefix = useId()
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    ref.current.showModal()
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    const trimmed = reason.trim()
    if (!trimmed) {
      setError("Indicá un motivo para registrar esta operación.")
      return
    }
    setBusy(true)
    setError("")
    try {
      await onConfirm(trimmed)
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={idPrefix + "-title"}
      onClose={close}
      className="m-auto w-[min(94vw,480px)] rounded-2xl border bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/45 backdrop:backdrop-blur-[3px]">
      <form onSubmit={handleSubmit} className="text-sm">
        <header className="flex items-start gap-3 border-b px-5 py-4">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-red-50 text-red-700">
            {icon === "revert" ? <RotateCcw size={19}/> : <AlertTriangle size={19}/>}
          </div>
          <div className="min-w-0 flex-1">
            <h1 id={idPrefix + "-title"} className="text-lg font-semibold tracking-tight text-slate-900">
              {title}
            </h1>
            {summary && (
              <p className="mt-0.5 text-xs font-medium text-slate-600">{summary}</p>
            )}
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => ref.current.close()}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
            <X size={18}/>
          </button>
        </header>

        <div className="space-y-3.5 px-5 py-4">
          {description && (
            <p className="rounded-xl border bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
              {description}
            </p>
          )}
          <div>
            <label htmlFor={idPrefix + "-reason"} className="block font-medium text-slate-800">
              {label}
            </label>
            <textarea
              id={idPrefix + "-reason"}
              rows={3}
              required
              autoFocus
              value={reason}
              onChange={e => { setReason(e.target.value); setError("") }}
              placeholder={placeholder}
              className="field mt-1.5 resize-y"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              {error}
            </p>
          )}
        </div>

        <footer className="flex flex-wrap justify-end gap-2 border-t bg-slate-50/60 px-5 py-3">
          <button type="button" disabled={busy} className="secondary" onClick={() => ref.current.close()}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy || !reason.trim()}
            className="primary bg-red-700 hover:bg-red-800 disabled:opacity-50">
            {icon === "revert" ? <RotateCcw size={15}/> : <AlertTriangle size={15}/>}
            {busy ? "Procesando…" : confirmLabel}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
