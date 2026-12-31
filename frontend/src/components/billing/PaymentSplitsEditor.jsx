import React from "react"
import { CheckCircle2, Plus, Trash2, Wallet } from "lucide-react"
import { ars, paymentMethods, roundMoney } from "../../data/billing"

let rowSeq = 1
export function makePaymentRow(method = "Efectivo", amount = "", reference = "") {
  rowSeq += 1
  return { key: `pay-${rowSeq}`, method, amount: amount === "" ? "" : String(amount), reference }
}

export function summarizePaymentRows(rows, balance, freeAmount = false) {
  const safeBalance = roundMoney(Math.max(0, Number(balance) || 0))
  const validRows = []
  let plannedTotal = 0

  for (const r of rows) {
    const num = roundMoney(Number(r.amount || 0))
    if (num > 0) {
      plannedTotal = roundMoney(plannedTotal + num)
      validRows.push({
        method: r.method,
        amount: num.toFixed(2),
        reference: (r.reference || "").trim(),
      })
    }
  }

  const remaining = freeAmount ? 0 : roundMoney(safeBalance - plannedTotal)
  const overpaid = freeAmount ? false : plannedTotal > safeBalance + 0.001
  return { validRows, plannedTotal, remaining, overpaid }
}

export default function PaymentSplitsEditor({
  rows,
  setRows,
  balance,
  idPrefix,
  disabled = false,
  freeAmount = false,
}) {
  const safeBalance = roundMoney(Math.max(0, Number(balance) || 0))
  const { validRows, plannedTotal, remaining, overpaid } = summarizePaymentRows(rows, safeBalance, freeAmount)

  function updateRow(key, patch) {
    setRows(current => current.map(r => (r.key === key ? { ...r, ...patch } : r)))
  }

  function addSplit() {
    const used = new Set(rows.map(r => r.method))
    const nextMethod = paymentMethods.find(m => !used.has(m)) || paymentMethods[0]
    const nextAmount = !freeAmount && remaining > 0 ? String(remaining) : ""
    setRows(current => [...current, makePaymentRow(nextMethod, nextAmount, "")])
  }

  function removeSplit(key) {
    setRows(current => {
      const next = current.filter(r => r.key !== key)
      return next.length ? next : [makePaymentRow("Efectivo", "", "")]
    })
  }

  function fillRemaining() {
    if (remaining <= 0) return
    setRows(current => {
      if (!current.length) return [makePaymentRow("Efectivo", String(remaining), "")]
      const emptyIdx = current.findIndex(r => !r.amount || Number(r.amount) <= 0)
      const targetIdx = emptyIdx >= 0 ? emptyIdx : current.length - 1
      return current.map((r, idx) => {
        if (idx !== targetIdx) return r
        const currentAmt = roundMoney(Number(r.amount || 0))
        return { ...r, amount: String(roundMoney(currentAmt + remaining)) }
      })
    })
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        {rows.map((row, idx) => (
          <div
            key={row.key}
            className="grid gap-2 sm:grid-cols-[155px_135px_minmax(0,1fr)_auto] sm:items-end">
            <div>
              <label htmlFor={`${idPrefix}-pm-${idx}`} className={idx > 0 ? "block text-[11px] font-medium text-slate-600 sm:sr-only" : "block text-[11px] font-medium text-slate-600"}>
                Medio de pago {rows.length > 1 ? `#${idx + 1}` : ""}
              </label>
              <select
                id={`${idPrefix}-pm-${idx}`}
                disabled={disabled}
                className="field py-1.5 text-xs"
                value={row.method}
                onChange={e => updateRow(row.key, { method: e.target.value })}>
                {paymentMethods.map(m => <option key={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-pa-${idx}`} className={idx > 0 ? "block text-[11px] font-medium text-slate-600 sm:sr-only" : "block text-[11px] font-medium text-slate-600"}>
                Importe (ARS)
              </label>
              <input
                id={`${idPrefix}-pa-${idx}`}
                disabled={disabled}
                type="number"
                step="0.01"
                min="0"
                className="field py-1.5 text-xs tabular-nums"
                value={row.amount}
                placeholder="0"
                onChange={e => updateRow(row.key, { amount: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-pr-${idx}`} className={idx > 0 ? "block text-[11px] font-medium text-slate-600 sm:sr-only" : "block text-[11px] font-medium text-slate-600"}>
                Referencia / lote
              </label>
              <input
                id={`${idPrefix}-pr-${idx}`}
                disabled={disabled}
                className="field py-1.5 text-xs"
                value={row.reference}
                placeholder="Opcional"
                onChange={e => updateRow(row.key, { reference: e.target.value })}
              />
            </div>
            <div className="flex h-10 items-center justify-end">
              {rows.length > 1 ? (
                <button
                  type="button"
                  disabled={disabled}
                  aria-label="Quitar medio de pago"
                  onClick={() => removeSplit(row.key)}
                  className="rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-700">
                  <Trash2 size={14}/>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={disabled || !row.amount}
                  onClick={() => updateRow(row.key, { amount: "" })}
                  className="rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-40">
                  Limpiar
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={addSplit}
          className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-teal-300 bg-teal-50/50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50">
          <Plus size={14}/>Agregar otro medio de pago
        </button>

        {!freeAmount && remaining > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={fillRemaining}
            className="text-xs font-semibold text-teal-800 hover:underline disabled:opacity-50">
            Completar saldo (+{ars(remaining)})
          </button>
        )}
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-xs ${
          overpaid
            ? "bg-red-50 text-red-900"
            : !freeAmount && remaining === 0 && plannedTotal > 0
              ? "bg-emerald-50/80 text-emerald-950"
              : "bg-slate-100/70 text-slate-700"
        }`}>
        <span className="inline-flex items-center gap-1.5 font-medium">
          {!freeAmount && remaining === 0 && plannedTotal > 0 ? (
            <CheckCircle2 size={14} className="text-emerald-700"/>
          ) : (
            <Wallet size={14} className={overpaid ? "text-red-700" : "text-slate-500"}/>
          )}
          A cobrar ahora ({validRows.length} {validRows.length === 1 ? "medio" : "medios"}):
          <strong className="tabular-nums">{ars(plannedTotal)}</strong>
        </span>
        <span className="font-semibold tabular-nums">
          {freeAmount
            ? "Quedará como saldo a favor del cliente"
            : overpaid
              ? `Excede el saldo en ${ars(plannedTotal - safeBalance)}`
              : remaining === 0 && plannedTotal > 0
                ? "Cubre el 100% del saldo"
                : plannedTotal > 0
                  ? `Quedarán ${ars(remaining)} pendientes`
                  : `Saldo pendiente: ${ars(safeBalance)}`}
        </span>
      </div>
    </div>
  )
}
