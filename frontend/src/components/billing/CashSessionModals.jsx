import React, { useEffect, useId, useRef, useState } from "react"
import {
  AlertTriangle, ArrowDownCircle, ArrowUpCircle, Check, Lock,
  Printer, Unlock, X,
} from "lucide-react"
import { shortDate } from "../../data/patients"
import { ars, formatDateTime } from "../../data/billing"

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
    ? movements.map(m => `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${esc(formatDateTime(m.occurred_at))}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${m.change_left != null ? "Retiro" : m.kind === "in" ? "Ingreso" : "Egreso"}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${esc(m.description)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600">
          ${m.kind === "in" ? "+" : "-"}${esc(ars(m.amount))}
        </td>
      </tr>
    `).join("")
    : `<tr><td colspan="4" style="padding:10px;text-align:center;color:#64748b">Sin movimientos de efectivo.</td></tr>`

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

    <h2 style="font-size:14px;margin:22px 0 8px">Movimientos de efectivo</h2>
    <table style="width:100%;border-collapse:collapse;font-size:12px">
      <thead>
        <tr style="background:#f8fafc;text-align:left">
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1">Fecha</th>
          <th style="padding:7px 8px;border-bottom:1px solid #cbd5e1">Tipo</th>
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

export function OpenCashModal({ sources, initialSource, history, defaultName, onSubmit, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const [sourceId, setSourceId] = useState(initialSource)
  const source = sources.find(s => s.id === sourceId)
  const [name, setName] = useState(defaultName)
  const last = history.find(s => s.name.toLowerCase() === name.trim().toLowerCase())
  const [customAmount, setCustomAmount] = useState(null)
  const openingAmount = customAmount ?? (source ? "" : "0")
  const recentNames = [...new Set(history.map(s => s.name))].slice(0, 4)
  const [notes, setNotes] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      await onSubmit({
        name: name.trim(),
        source_session_id: sourceId || undefined,
        opening_amount: openingAmount || "0",
        opening_notes: notes.trim(),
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
      className="panel m-auto w-[min(94vw,460px)] backdrop:bg-slate-900/35">
      <form className="grid gap-4 text-sm" onSubmit={save}>
        <div className="flex items-center justify-between">
          <h1 id={idPrefix + "-title"} className="flex items-center gap-2 text-xl font-semibold">
            <Unlock size={20} className="text-teal-700"/>Abrir caja del día
          </h1>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>

        {!!sources.length && <div>
          <label className="font-medium">Origen del fondo inicial
            <select className="field" value={sourceId} onChange={e => {
              setSourceId(e.target.value)
              setCustomAmount(null)
            }}>
              <option value="">Fondo propio o cambio anterior</option>
              {sources.map(s => <option key={s.id} value={s.id}>Transferir desde {s.name} · {ars(s.expected_cash)}</option>)}
            </select>
          </label>
          {source && <p className="mt-2 text-xs text-teal-800">Al abrir, se descuenta el importe de {source.name} y se acredita en la nueva caja.</p>}
        </div>}
        {!!recentNames.length && <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-600">Recientes</span>
          {recentNames.map(label => <button type="button" key={label}
            onClick={() => { setName(label); if (!source) setCustomAmount(null) }}
            className="rounded-lg bg-teal-50 px-3 py-1 text-xs font-medium text-teal-900">{label}</button>)}
        </div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={idPrefix + "-name"} className="block font-medium">Nombre de caja</label>
            <input id={idPrefix + "-name"} className="field" required maxLength={60}
              placeholder="Ej. Recepción" value={name} onChange={e => { setName(e.target.value); if (!source) setCustomAmount(null) }}/>
          </div>
          <div>
            <label htmlFor={idPrefix + "-amt"} className="block font-medium">{source ? "Importe a transferir" : "Fondo inicial (ARS)"}</label>
            <input id={idPrefix + "-amt"} type="number" step="0.01" min={source ? "0.01" : "0"}
              max={source?.expected_cash} required placeholder="$ 0,00"
              className="field tabular-nums" value={openingAmount}
              onChange={e => setCustomAmount(e.target.value)}/>
            {!source && last && <p className="mt-1 text-xs text-slate-600">Último cierre declarado · {ars(last.counted_cash)}. <button type="button" className="font-semibold text-teal-800" onClick={() => setCustomAmount(last.counted_cash)}>Usar ese importe</button></p>}
          </div>
        </div>

        <div>
          <label htmlFor={idPrefix + "-notes"} className="block font-medium">Observaciones de apertura</label>
          <input id={idPrefix + "-notes"} className="field" value={notes}
            onChange={e => setNotes(e.target.value)} placeholder="Ej. Cambio en caja turno mañana"/>
        </div>

        {error && <p role="alert" className="text-red-700">{error}</p>}

        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={busy} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Abriendo…" : source ? "Abrir y transferir" : "Abrir caja"}
          </button>
        </div>
      </form>
    </dialog>
  )
}

export function CashMovementModal({ session, onSubmit, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const [kind, setKind] = useState("out")
  const [amount, setAmount] = useState("")
  const [description, setDescription] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      await onSubmit(session.id, { kind, amount, description: description.trim() })
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="panel m-auto w-[min(94vw,460px)] backdrop:bg-slate-900/35">
      <form className="grid gap-4 text-sm" onSubmit={save}>
        <div className="flex items-center justify-between">
          <h1 id={idPrefix + "-title"} className="text-xl font-semibold">Movimiento de efectivo</h1>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-pressed={kind === "out"} onClick={() => setKind("out")}
            className="flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 font-medium text-slate-700 aria-pressed:border-red-300 aria-pressed:bg-red-50 aria-pressed:text-red-800">
            <ArrowUpCircle size={16}/>Gasto
          </button>
          <button type="button" aria-pressed={kind === "in"} onClick={() => setKind("in")}
            className="flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 font-medium text-slate-700 aria-pressed:border-emerald-300 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-800">
            <ArrowDownCircle size={16}/>Ingreso / Cambio
          </button>
        </div>

        <div>
          <label htmlFor={idPrefix + "-amt"} className="block font-medium">Importe (ARS)</label>
          <input id={idPrefix + "-amt"} type="number" step="0.01" min="0.01" required autoFocus
            className="field tabular-nums" value={amount} onChange={e => setAmount(e.target.value)}/>
        </div>

        <div>
          <label htmlFor={idPrefix + "-desc"} className="block font-medium">Concepto</label>
          <input id={idPrefix + "-desc"} required pattern=".*\S.*" maxLength={240} className="field"
            value={description} onChange={e => setDescription(e.target.value)}
            placeholder={kind === "out" ? "Ej. Compra de insumos de limpieza" : "Ej. Refuerzo de billetes chicos"}/>
        </div>

        {error && <p role="alert" className="text-red-700">{error}</p>}

        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={busy} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Registrando…" : "Guardar movimiento"}
          </button>
        </div>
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
              Arqueo y cierre de caja · {session.name} · {shortDate(session.business_date)}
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
          {openOrdersCount > 0 && (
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
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">Movimientos de efectivo</h2>
              <div className="divide-y rounded-xl border text-xs">
                {movements.map(m => (
                  <div key={m.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                    <div>
                      <span className={`mr-2 rounded-full px-2 py-0.5 font-medium ${
                        m.kind === "in" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                      }`}>
                        {m.change_left != null ? "Retiro" : m.kind === "in" ? "Ingreso" : "Egreso"}
                      </span>
                      <span className="font-medium text-slate-900">{m.description}</span>
                      <p className="mt-0.5 text-[11px] text-slate-500">{formatDateTime(m.occurred_at)} · {m.recorded_by_name}</p>
                    </div>
                    <strong className={`tabular-nums ${m.kind === "in" ? "text-emerald-700" : "text-red-700"}`}>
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
