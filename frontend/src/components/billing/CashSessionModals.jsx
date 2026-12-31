import React, { useEffect, useId, useRef, useState } from "react"
import {
  AlertTriangle, ArrowDownCircle, ArrowLeftRight, ArrowUpCircle, Check, Lock,
  Printer, Unlock, X,
} from "lucide-react"
import { shortDate } from "../../data/patients"
import { ars, formatDateTime, movementCategories, movementMethods } from "../../data/billing"

const esc = value =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

export function diffMeta(diff) {
  const n = Number(diff || 0)
  if (Math.abs(n) < 0.005) {
    return ["Caja cuadrada", "bg-emerald-100 text-emerald-800"]
  }
  if (n > 0) {
    return ["Sobrante +" + ars(n), "bg-sky-100 text-sky-900"]
  }
  return ["Faltante " + ars(n), "bg-red-100 text-red-800"]
}

export function printCashCloseReport(session) {
  const win = window.open("", "_blank", "width=780,height=920")
  if (!win) return
  const summary = session.summary || {}
  const methods = summary.by_method || []
  const movements = session.movements || []
  const [diffText] = session.status === "closed" ? diffMeta(session.difference) : ["Caja abierta"]

  const methodRows = methods.length
    ? methods.map(m => `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-weight:600">${esc(m.method)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${m.count}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${esc(ars(m.payments))}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${esc(ars(m.deposits))}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${esc(ars(m.refunds))}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700">${esc(ars(m.net))}</td>
      </tr>
    `).join("")
    : `<tr><td colspan="6" style="padding:10px;text-align:center;color:#64748b">Sin cobros ni señas registrados en esta jornada.</td></tr>`

  const movRows = movements.length
    ? movements.map(m => {
        const meta = [m.category, m.reference ? "Ref: " + m.reference : ""].filter(Boolean).join(" · ")
        return `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${esc(formatDateTime(m.occurred_at))}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${m.change_left != null ? "Retiro" : m.kind === "in" ? "Ingreso" : "Egreso"}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${esc(m.method || "Efectivo")}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${esc(m.description)}${meta ? `<div style="font-size:11px;color:#64748b">${esc(meta)}</div>` : ""}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600">
          ${m.kind === "in" ? "+" : "-"}${esc(ars(m.amount))}
        </td>
      </tr>
    `
      }).join("")
    : `<tr><td colspan="5" style="padding:10px;text-align:center;color:#64748b">Sin movimientos manuales registrados.</td></tr>`

  win.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Cierre de caja ${esc(session.business_date)}</title></head>
  <body style="font-family:Inter,system-ui,sans-serif;color:#0f172a;padding:32px;max-width:740px;margin:auto">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f766e;padding-bottom:14px">
      <div>
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#0f766e;font-weight:700">Resumen de cierre de caja</div>
        <h1 style="margin:4px 0 0;font-size:22px">${esc(session.name)} · ${esc(shortDate(session.business_date))} · ${esc(session.branch_name)}</h1>
      </div>
      <div style="text-align:right;font-size:12px;color:#475569">
        <div>Apertura: ${esc(formatDateTime(session.opened_at))} (${esc(session.opened_by_name)})</div>
        ${session.closed_at ? `<div>Cierre: ${esc(formatDateTime(session.closed_at))} (${esc(session.closed_by_name)})</div>` : "<div>Estado: Abierta</div>"}
      </div>
    </div>

    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:18px;font-size:12px">
      <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px">
        <div style="color:#64748b">Fondo inicial</div>
        <div style="font-size:16px;font-weight:700;margin-top:4px">${esc(ars(session.opening_amount))}</div>
      </div>
      <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px">
        <div style="color:#64748b">Efectivo calculado</div>
        <div style="font-size:16px;font-weight:700;margin-top:4px">${esc(ars(session.expected_cash))}</div>
      </div>
      <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px">
        <div style="color:#64748b">Efectivo declarado</div>
        <div style="font-size:16px;font-weight:700;margin-top:4px">${session.counted_cash != null ? esc(ars(session.counted_cash)) : "—"}</div>
      </div>
      <div style="border:1px solid #cbd5e1;border-radius:8px;padding:10px">
        <div style="color:#64748b">Resultado arqueo</div>
        <div style="font-size:15px;font-weight:700;margin-top:4px">${esc(diffText)}</div>
      </div>
    </div>

    <h2 style="font-size:14px;margin:22px 0 8px">Desglose por medio de pago</h2>
    <table style="width:100%;border-collapse:collapse;font-size:12px">
      <thead>
        <tr style="background:#f8fafc;text-align:left">
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1">Medio</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1;text-align:right">Ops.</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1;text-align:right">Cobros</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1;text-align:right">Señas</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1;text-align:right">Devoluciones</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1;text-align:right">Neto</th>
        </tr>
      </thead>
      <tbody>${methodRows}</tbody>
    </table>

    <h2 style="font-size:14px;margin:22px 0 8px">Movimientos de caja</h2>
    <table style="width:100%;border-collapse:collapse;font-size:12px">
      <thead>
        <tr style="background:#f8fafc;text-align:left">
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1">Fecha</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1">Tipo</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1">Medio</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1">Concepto</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1;text-align:right">Importe</th>
        </tr>
      </thead>
      <tbody>${movRows}</tbody>
    </table>

    <div style="margin-top:20px;border-top:1px solid #cbd5e1;padding-top:12px;font-size:13px">
      <div>Otros medios (transferencias, tarjetas, MP): <strong>${esc(ars(session.expected_non_cash))}</strong></div>
      <div style="margin-top:4px;font-size:15px">Total jornada (efectivo calculado + otros medios): <strong>${esc(ars(session.expected_total))}</strong></div>
      ${session.closing_notes ? `<p style="margin-top:10px;color:#475569"><strong>Observaciones:</strong> ${esc(session.closing_notes)}</p>` : ""}
    </div>
  </body></html>`)
  win.document.close()
  win.focus()
  win.print()
}

export function OpenCashModal({
  registers = [],
  initialRegisterId = "",
  kindFilter = "",
  defaultKind = "daily",
  openSessions = [],
  sources = [],
  initialSource = "",
  history = [],
  onCreateRegister,
  onSubmit,
  close,
}) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const openRegisterIds = new Set(openSessions.map(s => s.register_id).filter(Boolean))
  const availableRegisters = registers.filter(r => {
    if (!r.active || openRegisterIds.has(r.id)) return false
    if (kindFilter && !initialRegisterId) {
      return (r.kind || "daily") === kindFilter
    }
    return true
  })
  const preferredId = availableRegisters.some(r => r.id === initialRegisterId)
    ? initialRegisterId
    : availableRegisters[0]?.id || ""

  const initialKind = kindFilter || defaultKind || "daily"
  const [creatingNew, setCreatingNew] = useState(availableRegisters.length === 0)
  const [registerId, setRegisterId] = useState(preferredId)
  const [newName, setNewName] = useState(
    initialKind === "periodic" ? (availableRegisters.length ? "" : "Caja del mes") : (registers.length ? "" : "Principal")
  )
  const [newKind, setNewKind] = useState(initialKind)
  const [sourceId, setSourceId] = useState(initialSource)
  const source = sources.find(s => s.id === sourceId)

  const selectedRegister = availableRegisters.find(r => r.id === registerId)
  const targetIsPeriodic = creatingNew ? newKind === "periodic" : selectedRegister?.kind === "periodic"
  const last = !creatingNew && selectedRegister
    ? history.find(
        s => s.status === "closed" && (
          s.register_id === selectedRegister.id ||
          s.name.toLowerCase() === selectedRegister.name.toLowerCase()
        )
      )
    : null

  const [customAmount, setCustomAmount] = useState(null)
  const openingAmount = customAmount ?? (source ? "" : "0")
  const [notes, setNotes] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      let targetRegisterId = registerId
      if (creatingNew) {
        const clean = newName.trim()
        if (!clean) {
          setError("Ingresá un nombre para la nueva caja.")
          setBusy(false)
          return
        }
        if (onCreateRegister) {
          const updatedList = await onCreateRegister({ name: clean, kind: newKind })
          const created = updatedList.find(r => r.name.toLowerCase() === clean.toLowerCase())
          if (created?.id) {
            targetRegisterId = created.id
            setRegisterId(created.id)
            setCreatingNew(false)
          }
        }
      }
      if (!targetRegisterId && !creatingNew) {
        setError("Elegí una caja disponible o creá una nueva.")
        setBusy(false)
        return
      }
      const payload = {
        source_session_id: sourceId || undefined,
        opening_amount: openingAmount || "0",
        opening_notes: notes.trim(),
      }
      if (targetRegisterId) {
        payload.register_id = targetRegisterId
      } else {
        payload.name = newName.trim()
      }
      await onSubmit(payload)
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto w-[min(94vw,500px)] overflow-hidden rounded-2xl border bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <form className="text-sm" onSubmit={save}>
        <header className="flex items-center gap-3 border-b px-5 py-4">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <Unlock size={19}/>
          </div>
          <div className="min-w-0 flex-1">
            <h1 id={idPrefix + "-title"} className="text-lg font-semibold tracking-tight">
              {targetIsPeriodic ? "Abrir caja periódica" : "Abrir jornada de caja"}
            </h1>
            <p className="text-xs text-slate-600">
              {targetIsPeriodic
                ? "Queda abierta varios días o todo el mes para transferencias, gastos y retiros."
                : "Elegí qué caja fija vas a abrir hoy y con qué fondo inicial de efectivo arranca."}
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </header>

        <div className="space-y-4 px-5 py-5">
          {!!sources.length && (
            <div>
              <label htmlFor={idPrefix + "-src"} className="block font-medium">Origen del fondo inicial</label>
              <select id={idPrefix + "-src"} className="field mt-1.5" value={sourceId} onChange={e => {
                setSourceId(e.target.value)
                setCustomAmount(null)
              }}>
                <option value="">Fondo propio o cambio anterior</option>
                {sources.map(s => (
                  <option key={s.id} value={s.id}>
                    Transferir desde {s.name} · {ars(s.expected_cash)}
                  </option>
                ))}
              </select>
              {source && (
                <p className="mt-1.5 text-xs text-teal-800">
                  Al abrir, se descuenta el importe de <strong>{source.name}</strong> y se acredita en la nueva jornada.
                </p>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor={idPrefix + (creatingNew ? "-name" : "-reg")} className="font-medium">
                  {creatingNew ? "Nueva caja fija" : "Caja"}
                </label>
                {availableRegisters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { setCreatingNew(v => !v); setCustomAmount(null); setError("") }}
                    className="text-xs font-semibold text-teal-800 hover:underline">
                    {creatingNew ? "Elegir existente" : "+ Nueva caja"}
                  </button>
                )}
              </div>
              {creatingNew ? (
                <div className="mt-1.5 space-y-2">
                  <input
                    id={idPrefix + "-name"}
                    className="field"
                    required
                    maxLength={60}
                    pattern=".*\S.*"
                    autoFocus
                    placeholder={newKind === "periodic" ? "Ej. Caja del mes, Caja fuerte" : "Ej. Recepción, Mostrador"}
                    value={newName}
                    onChange={e => setNewName(e.target.value)}
                  />
                  <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 text-xs">
                    <button
                      type="button"
                      aria-pressed={newKind === "daily"}
                      onClick={() => setNewKind("daily")}
                      className="rounded-md py-1 font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                      Diaria
                    </button>
                    <button
                      type="button"
                      aria-pressed={newKind === "periodic"}
                      onClick={() => setNewKind("periodic")}
                      className="rounded-md py-1 font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-sky-800 aria-pressed:shadow-xs">
                      Periódica / mes
                    </button>
                  </div>
                </div>
              ) : (
                <select
                  id={idPrefix + "-reg"}
                  className="field mt-1.5"
                  required
                  value={registerId}
                  onChange={e => { setRegisterId(e.target.value); if (!source) setCustomAmount(null) }}>
                  {availableRegisters.map(r => (
                    <option key={r.id} value={r.id}>
                      {r.name} · {r.kind === "periodic" ? "Periódica" : "Diaria"}
                    </option>
                  ))}
                </select>
              )}
              {availableRegisters.length === 0 && registers.length > 0 && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {kindFilter === "periodic"
                    ? "Creá una caja periódica (ej. Caja del mes, Pozo o Caja fuerte) para empezar."
                    : "No hay otra caja disponible cerrada. Creá una nueva para operar en paralelo."}
                </p>
              )}
            </div>

            <div>
              <label htmlFor={idPrefix + "-amt"} className="block font-medium">
                {source ? "Importe a transferir (ARS)" : "Fondo inicial (ARS)"}
              </label>
              <input
                id={idPrefix + "-amt"}
                type="number"
                step="0.01"
                min={source ? "0.01" : "0"}
                max={source?.expected_cash}
                required
                placeholder="$ 0,00"
                className="field mt-1.5 tabular-nums"
                value={openingAmount}
                onChange={e => setCustomAmount(e.target.value)}
              />
              {!source && last && (
                <p className="mt-1 text-xs text-slate-600">
                  Último cierre · {ars(last.counted_cash)}.{" "}
                  <button type="button" className="font-semibold text-teal-800 hover:underline"
                    onClick={() => setCustomAmount(last.counted_cash)}>
                    Usar importe
                  </button>
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor={idPrefix + "-notes"} className="block font-medium">Observaciones de apertura</label>
            <input id={idPrefix + "-notes"} className="field mt-1.5" value={notes}
              onChange={e => setNotes(e.target.value)} placeholder="Ej. Cambio en caja turno mañana"/>
          </div>

          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">{error}</p>}
        </div>

        <footer className="flex justify-end gap-2 border-t bg-slate-50/60 px-5 py-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={busy} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Abriendo…" : source ? "Abrir y transferir" : targetIsPeriodic ? "Abrir período" : "Abrir jornada"}
          </button>
        </footer>
      </form>
    </dialog>
  )
}

export function CashMovementModal({ session, onSubmit, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const [kind, setKind] = useState("out")
  const [method, setMethod] = useState("Efectivo")
  const [category, setCategory] = useState("")
  const [reference, setReference] = useState("")
  const [amount, setAmount] = useState("")
  const [description, setDescription] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const categories = movementCategories[kind] || []
  const isCash = method.trim().toLowerCase() === "efectivo"

  function switchKind(nextKind) {
    setKind(nextKind)
    if (category && !(movementCategories[nextKind] || []).includes(category)) {
      setCategory("")
    }
  }

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      await onSubmit(session.id, {
        kind,
        method,
        category,
        reference: reference.trim(),
        amount,
        description: description.trim(),
      })
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto w-[min(95vw,540px)] overflow-hidden rounded-2xl border bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <form className="text-sm" onSubmit={save}>
        <header className="flex items-center gap-3 border-b px-5 py-4">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <ArrowLeftRight size={19}/>
          </div>
          <div className="min-w-0 flex-1">
            <h1 id={idPrefix + "-title"} className="text-lg font-semibold tracking-tight">
              Movimiento de caja
            </h1>
            <p className="text-xs text-slate-600">
              {session.name} · Registrá ingresos o egresos en efectivo, transferencia, tarjeta o Mercado Pago.
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </header>

        <div className="space-y-4 px-5 py-5">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" aria-pressed={kind === "out"} onClick={() => switchKind("out")}
              className="flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 font-medium text-slate-700 transition-colors aria-pressed:border-red-300 aria-pressed:bg-red-50 aria-pressed:text-red-800">
              <ArrowUpCircle size={16}/>Egreso / Gasto
            </button>
            <button type="button" aria-pressed={kind === "in"} onClick={() => switchKind("in")}
              className="flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 font-medium text-slate-700 transition-colors aria-pressed:border-emerald-300 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-800">
              <ArrowDownCircle size={16}/>Ingreso
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={idPrefix + "-amt"} className="block font-medium">Importe (ARS)</label>
              <input id={idPrefix + "-amt"} type="number" step="0.01" min="0.01" required autoFocus
                placeholder="$ 0,00"
                className="field mt-1.5 tabular-nums" value={amount} onChange={e => setAmount(e.target.value)}/>
            </div>
            <div>
              <label htmlFor={idPrefix + "-method"} className="block font-medium">Medio de pago</label>
              <select id={idPrefix + "-method"} className="field mt-1.5" value={method}
                onChange={e => setMethod(e.target.value)}>
                {movementMethods.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          </div>

          {!isCash && (
            <p className="rounded-lg border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs text-sky-900">
              Al registrarse por <strong>{method}</strong>, este movimiento no cambia el efectivo físico del cajón y se refleja en <strong>Otros medios</strong>.
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={idPrefix + "-cat"} className="block font-medium">Categoría / Rubro</label>
              <select id={idPrefix + "-cat"} className="field mt-1.5" value={category}
                onChange={e => setCategory(e.target.value)}>
                <option value="">Sin categoría</option>
                {categories.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={idPrefix + "-ref"} className="block font-medium">Comprobante / Referencia</label>
              <input id={idPrefix + "-ref"} maxLength={120} className="field mt-1.5"
                value={reference} onChange={e => setReference(e.target.value)}
                placeholder={kind === "out" ? "Ej. FC A 0001-0452 · Proveedor" : "Ej. N.º de operación o recibo"}/>
            </div>
          </div>

          <div>
            <label htmlFor={idPrefix + "-desc"} className="block font-medium">Concepto</label>
            <input id={idPrefix + "-desc"} required pattern=".*\S.*" maxLength={240} className="field mt-1.5"
              value={description} onChange={e => setDescription(e.target.value)}
              placeholder={kind === "out" ? "Ej. Pago distribuidora o compra de insumos" : "Ej. Refuerzo de cambio o reintegro"}/>
          </div>

          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">{error}</p>}
        </div>

        <footer className="flex justify-end gap-2 border-t bg-slate-50/60 px-5 py-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={busy} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Registrando…" : "Guardar movimiento"}
          </button>
        </footer>
      </form>
    </dialog>
  )
}

export function CloseCashModal({ session, openOrdersCount = 0, onSubmit, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const summary = session.summary || {}
  const expectedCash = Number(session.expected_cash || 0)
  const [countedCash, setCountedCash] = useState("")
  const [notes, setNotes] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const countedNum = countedCash === "" ? null : Number(countedCash)
  const liveDiff = countedNum !== null && !Number.isNaN(countedNum)
    ? (Math.round(countedNum * 100) - Math.round(expectedCash * 100)) / 100
    : null
  const [diffText, diffBadge] = liveDiff !== null ? diffMeta(liveDiff) : ["", ""]

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      await onSubmit(session.id, {
        counted_cash: countedCash,
        reviewed_cash: session.expected_cash,
        closing_notes: notes.trim(),
      })
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto max-h-none w-[min(96vw,700px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <form onSubmit={save} className="flex max-h-[92dvh] flex-col text-sm">
        <header className="flex shrink-0 items-center gap-3 border-b px-5 py-4">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <Lock size={20}/>
          </div>
          <div className="min-w-0 flex-1">
            <h1 id={idPrefix + "-title"} className="text-lg font-semibold sm:text-xl">
              Arqueo y cierre de caja · {session.name} · {session.register_kind === "periodic" ? "Desde " : ""}{shortDate(session.business_date)}
            </h1>
            <p className="text-xs text-slate-600">
              Abierta {formatDateTime(session.opened_at)} por {session.opened_by_name}
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={19}/></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
          <div className="grid items-center gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-3">
            <div>Calculado<strong className="mt-1 block text-lg tabular-nums">{ars(expectedCash)}</strong></div>
            <label className="font-medium">Declarado
              <input type="number" step="0.01" min="0" required autoFocus placeholder="$ 0,00"
                className="field bg-white tabular-nums" value={countedCash} onChange={e => setCountedCash(e.target.value)}/>
            </label>
            <div aria-live="polite">Diferencia
              <span className={"mt-1 block rounded-lg px-2 py-1.5 text-sm font-semibold " + diffBadge}>
                {liveDiff === null ? "—" : liveDiff === 0 ? ars(0) + " · Cuadrada" : diffText}
              </span>
            </div>
          </div>
          {openOrdersCount > 0 && session.register_kind !== "periodic" && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-700"/>
              <p>
                Hay <strong>{openOrdersCount}</strong> {openOrdersCount === 1 ? "comanda abierta" : "comandas abiertas"} sin cerrar.
                Podés cerrar la caja igual si corresponden a atenciones que continúan mañana.
              </p>
            </div>
          )}

          {/* Fórmula del cajón de efectivo */}
          <div className="rounded-xl border bg-slate-50 p-4 text-xs">
            <h2 className="font-semibold uppercase tracking-wide text-slate-600">Cálculo de efectivo calculado en cajón</h2>
            <dl className="mt-3 space-y-1.5">
              <div className="flex justify-between"><dt className="text-slate-600">Fondo inicial</dt><dd className="font-medium tabular-nums">{ars(session.opening_amount)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-600">Cobros y señas en efectivo (neto)</dt><dd className="font-medium tabular-nums text-emerald-700">+ {ars(summary.cash_payments_net)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-600">Ingresos de efectivo</dt><dd className="font-medium tabular-nums text-emerald-700">+ {ars(summary.cash_in)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-600">Egresos / retiros de efectivo</dt><dd className="font-medium tabular-nums text-red-700">− {ars(summary.cash_out)}</dd></div>
              <div className="flex justify-between border-t pt-2 text-sm font-semibold text-slate-900">
                <dt>Efectivo calculado en cajón</dt>
                <dd className="tabular-nums text-teal-900">{ars(session.expected_cash)}</dd>
              </div>
            </dl>
          </div>

          {/* Desglose por medio */}
          {!!(summary.by_method || []).length && (
            <div tabIndex={0} role="region" aria-label="Resumen por medio de pago" className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                  <tr className="border-b">
                    <th scope="col" className="px-3 py-2">Medio de pago</th>
                    <th scope="col" className="px-3 py-2 text-right">Ops.</th>
                    <th scope="col" className="px-3 py-2 text-right">Cobros</th>
                    <th scope="col" className="px-3 py-2 text-right">Señas</th>
                    <th scope="col" className="px-3 py-2 text-right">Neto</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {summary.by_method.map(m => (
                    <tr key={m.method}>
                      <th scope="row" className="px-3 py-2 font-medium text-slate-900">{m.method}</th>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-600">{m.count}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{ars(m.payments)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{ars(m.deposits)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{ars(m.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div>
            <label htmlFor={idPrefix + "-notes"} className="block font-medium">Observaciones del cierre</label>
            <textarea id={idPrefix + "-notes"} rows={2} className="field resize-y"
              value={notes} onChange={e => setNotes(e.target.value)}
              placeholder={liveDiff && Math.abs(liveDiff) >= 0.01 ? "Explicá el motivo de la diferencia detectada…" : "Opcional (ej. Todo cuadrado, efectivo guardado en caja fuerte)"}/>
          </div>
        </div>

        <footer className="shrink-0 space-y-2 border-t bg-white px-5 py-3">
          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
            <button type="submit" disabled={busy} className="primary disabled:opacity-50">
              <Lock size={15}/>{busy ? "Cerrando caja…" : "Confirmar cierre de caja"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  )
}

export function CashSessionDetailModal({ session, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const summary = session.summary || {}
  const methods = summary.by_method || []
  const movements = session.movements || []
  const [diffText, diffBadge] = session.status === "closed"
    ? diffMeta(session.difference)
    : ["Caja abierta", "bg-emerald-100 text-emerald-800"]

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto max-h-none w-[min(96vw,700px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <div className="flex max-h-[92dvh] flex-col text-sm">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 id={idPrefix + "-title"} className="text-lg font-semibold">
                Cierre de caja · {session.name} · {shortDate(session.business_date)}
              </h1>
              <span className={"rounded-full px-2.5 py-0.5 text-xs font-semibold " + diffBadge}>{diffText}</span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Apertura {formatDateTime(session.opened_at)} ({session.opened_by_name})
              {session.closed_at && ` · Cierre ${formatDateTime(session.closed_at)} (${session.closed_by_name})`}
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={19}/></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border bg-slate-50 p-3">
              <p className="text-[11px] uppercase text-slate-500">Fondo inicial</p>
              <p className="mt-1 font-semibold tabular-nums">{ars(session.opening_amount)}</p>
            </div>
            <div className="rounded-xl border bg-slate-50 p-3">
              <p className="text-[11px] uppercase text-slate-500">Efectivo calculado</p>
              <p className="mt-1 font-semibold tabular-nums">{ars(session.expected_cash)}</p>
            </div>
            <div className="rounded-xl border bg-slate-50 p-3">
              <p className="text-[11px] uppercase text-slate-500">Efectivo declarado</p>
              <p className="mt-1 font-semibold tabular-nums">
                {session.counted_cash != null ? ars(session.counted_cash) : "—"}
              </p>
            </div>
            <div className="rounded-xl border bg-slate-50 p-3">
              <p className="text-[11px] uppercase text-slate-500">Otros medios</p>
              <p className="mt-1 font-semibold tabular-nums">{ars(session.expected_non_cash)}</p>
            </div>
          </div>

          <div>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">Desglose por medio de pago</h2>
            <div tabIndex={0} role="region" aria-label="Desglose por medio de pago" className="overflow-x-auto rounded-xl border">
              <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                  <tr className="border-b">
                    <th scope="col" className="px-3 py-2">Medio</th>
                    <th scope="col" className="px-3 py-2 text-right">Ops.</th>
                    <th scope="col" className="px-3 py-2 text-right">Cobros</th>
                    <th scope="col" className="px-3 py-2 text-right">Señas</th>
                    <th scope="col" className="px-3 py-2 text-right">Devol.</th>
                    <th scope="col" className="px-3 py-2 text-right">Neto</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {methods.map(m => (
                    <tr key={m.method}>
                      <th scope="row" className="px-3 py-2 font-medium text-slate-900">{m.method}</th>
                      <td className="px-3 py-2 text-right tabular-nums">{m.count}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{ars(m.payments)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{ars(m.deposits)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{ars(m.refunds)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{ars(m.net)}</td>
                    </tr>
                  ))}
                  {!methods.length && (
                    <tr><td colSpan={6} className="px-3 py-4 text-center text-slate-500">Sin cobros registrados.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {!!movements.length && (
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">Movimientos de caja</h2>
              <div className="divide-y rounded-xl border text-xs">
                {movements.map(m => (
                  <div key={m.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <div>
                      <span className={`mr-1.5 rounded-full px-2 py-0.5 font-medium ${
                        m.kind === "in" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                      }`}>
                        {m.change_left != null ? "Retiro" : m.kind === "in" ? "Ingreso" : "Egreso"}
                      </span>
                      <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
                        {m.method || "Efectivo"}
                      </span>
                      <span className="font-medium text-slate-900">{m.description}</span>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {[m.category, m.reference ? "Ref: " + m.reference : "", formatDateTime(m.occurred_at), m.recorded_by_name].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <strong className={`shrink-0 tabular-nums ${m.kind === "in" ? "text-emerald-700" : "text-red-700"}`}>
                      {m.kind === "in" ? "+" : "−"}{ars(m.amount)}
                    </strong>
                  </div>
                ))}
              </div>
            </div>
          )}

          {session.closing_notes && (
            <p className="rounded-lg border bg-slate-50 p-3 text-xs text-slate-700">
              <strong>Observaciones:</strong> {session.closing_notes}
            </p>
          )}
        </div>

        <footer className="flex shrink-0 justify-end gap-2 border-t bg-white px-5 py-3">
          <button type="button" className="secondary" onClick={() => printCashCloseReport(session)}>
            <Printer size={15}/>Imprimir resumen
          </button>
          <button type="button" className="primary" onClick={() => ref.current.close()}>Cerrar</button>
        </footer>
      </div>
    </dialog>
  )
}
