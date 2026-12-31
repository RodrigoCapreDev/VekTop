import React, { useEffect, useId, useRef, useState } from "react"
import {
  Archive, Check, ChevronDown, Landmark, Pencil, Plus, RotateCcw, Unlock, X,
} from "lucide-react"
import { ars } from "../../data/billing"
import { shortDate } from "../../data/patients"

export default function CashRegistersModal({
  registers = [],
  openSessions = [],
  allSessions = [],
  isAdmin = false,
  onSaveRegister,
  onOpenRegister,
  close,
}) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const [newName, setNewName] = useState("")
  const [renamingId, setRenamingId] = useState(null)
  const [renameValue, setRenameValue] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  const openByRegisterId = new Map(openSessions.map(s => [s.register_id, s]))
  const activeRegisters = registers.filter(r => r.active)
  const archivedRegisters = registers.filter(r => !r.active)

  function lastClosedFor(reg) {
    return allSessions.find(
      s => s.status === "closed" && (s.register_id === reg.id || s.name.toLowerCase() === reg.name.toLowerCase())
    )
  }

  async function run(fn, okText) {
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await fn()
      if (okText) setNotice(okText)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleCreate(e) {
    e.preventDefault()
    const clean = newName.trim()
    if (!clean) return
    await run(async () => {
      await onSaveRegister({ name: clean })
      setNewName("")
    }, `Caja "${clean}" creada.`)
  }

  async function handleRename(e, regId) {
    e.preventDefault()
    const clean = renameValue.trim()
    if (!clean) return
    await run(async () => {
      await onSaveRegister({ id: regId, name: clean })
      setRenamingId(null)
      setRenameValue("")
    }, "Nombre de caja actualizado.")
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={idPrefix + "-title"}
      onClose={close}
      className="m-auto max-h-none w-[min(95vw,580px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <div className="flex max-h-[90dvh] flex-col text-sm">
        <header className="flex shrink-0 items-center gap-3 border-b px-5 py-4">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <Landmark size={20}/>
          </div>
          <div className="min-w-0 flex-1">
            <h1 id={idPrefix + "-title"} className="text-lg font-semibold tracking-tight sm:text-xl">
              Cajas de la clínica
            </h1>
            <p className="text-xs text-slate-600">
              Puestos de cobro fijos de la sede (ej. Principal, Mostrador, Farmacia). Cada caja abre y cierra su propia jornada diaria.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={() => ref.current.close()}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X size={19}/>
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
          {/* Crear nueva caja fija */}
          <form onSubmit={handleCreate} className="rounded-xl border bg-slate-50/80 p-3.5">
            <label htmlFor={idPrefix + "-new"} className="block text-xs font-semibold text-slate-700">
              Nueva caja fija
            </label>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <input
                id={idPrefix + "-new"}
                className="field flex-1 bg-white"
                maxLength={60}
                required
                pattern=".*\S.*"
                value={newName}
                onChange={e => { setNewName(e.target.value); setError("") }}
                placeholder="Ej. Mostrador, Farmacia, Caja fuerte…"
              />
              <button type="submit" disabled={busy || !newName.trim()} className="primary shrink-0 disabled:opacity-50">
                <Plus size={15}/>Crear caja
              </button>
            </div>
          </form>

          {/* Cajas habilitadas */}
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Cajas habilitadas ({activeRegisters.length})
            </h2>
            {!activeRegisters.length ? (
              <p className="rounded-xl border border-dashed bg-slate-50 p-4 text-center text-xs text-slate-600">
                Creá tu primera caja fija arriba para empezar a abrir jornadas diarias.
              </p>
            ) : (
              <div className="divide-y rounded-xl border bg-white">
                {activeRegisters.map(reg => {
                  const openSession = openByRegisterId.get(reg.id)
                  const lastClosed = lastClosedFor(reg)
                  const isRenaming = renamingId === reg.id
                  return (
                    <div key={reg.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      {isRenaming ? (
                        <form onSubmit={e => handleRename(e, reg.id)} className="flex flex-1 flex-wrap items-center gap-2">
                          <input
                            aria-label="Nuevo nombre de caja"
                            className="field flex-1 py-1.5 text-sm"
                            maxLength={60}
                            required
                            autoFocus
                            value={renameValue}
                            onChange={e => setRenameValue(e.target.value)}
                          />
                          <button type="submit" disabled={busy} className="primary py-1.5 text-xs">
                            <Check size={14}/>Guardar
                          </button>
                          <button type="button" className="secondary py-1.5 text-xs"
                            onClick={() => setRenamingId(null)}>
                            Cancelar
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">{reg.name}</span>
                              {openSession ? (
                                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                  openSession.is_previous_day
                                    ? "bg-amber-100 text-amber-900"
                                    : "bg-emerald-100 text-emerald-900"
                                }`}>
                                  {openSession.is_previous_day
                                    ? `Cierre pendiente (${shortDate(openSession.business_date)})`
                                    : `Abierta · ${ars(openSession.expected_cash)}`}
                                </span>
                              ) : (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                  Cerrada
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {openSession
                                ? `Abierta por ${openSession.opened_by_name}`
                                : lastClosed
                                  ? `Último cierre (${shortDate(lastClosed.business_date)}): ${ars(lastClosed.counted_cash)}`
                                  : "Sin jornadas registradas todavía"}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {!openSession && onOpenRegister && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  ref.current.close()
                                  onOpenRegister(reg.id)
                                }}
                                className="secondary py-1 text-xs font-semibold text-teal-800">
                                <Unlock size={13}/>Abrir jornada
                              </button>
                            )}
                            {isAdmin && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  aria-label={`Renombrar ${reg.name}`}
                                  title="Renombrar caja"
                                  onClick={() => { setRenamingId(reg.id); setRenameValue(reg.name) }}
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                                  <Pencil size={15}/>
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || Boolean(openSession)}
                                  aria-label={`Archivar ${reg.name}`}
                                  title={openSession ? "Cerrá la jornada antes de archivar esta caja" : "Archivar caja"}
                                  onClick={() => run(
                                    () => onSaveRegister({ id: reg.id, active: false }),
                                    `Caja "${reg.name}" archivada.`
                                  )}
                                  className="rounded-lg p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-40">
                                  <Archive size={15}/>
                                </button>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Cajas archivadas */}
          {!!archivedRegisters.length && (
            <details className="group rounded-xl border bg-slate-50/70">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-700">
                <span>Cajas archivadas ({archivedRegisters.length})</span>
                <ChevronDown size={14} className="transition-transform group-open:rotate-180"/>
              </summary>
              <div className="divide-y border-t bg-white">
                {archivedRegisters.map(reg => (
                  <div key={reg.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                    <span className="font-medium text-slate-600">{reg.name}</span>
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => run(
                          () => onSaveRegister({ id: reg.id, active: true }),
                          `Caja "${reg.name}" restaurada.`
                        )}
                        className="secondary py-1 text-xs">
                        <RotateCcw size={12}/>Restaurar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>

        <footer className="shrink-0 space-y-2 border-t bg-white px-5 py-3">
          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          {notice && <p role="status" className="text-xs font-medium text-teal-800">{notice}</p>}
          <div className="flex justify-end">
            <button type="button" className="secondary" onClick={() => ref.current.close()}>Cerrar</button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
