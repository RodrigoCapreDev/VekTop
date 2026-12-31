import React, { useEffect, useRef, useState } from "react"
import { ArrowLeftRight, ArrowUpFromLine, X } from "lucide-react"
import { ars } from "../../data/billing"

const cents = value => Math.round(Number(value || 0) * 100)

export default function CashTransferModal({ registers, active, pool, onSubmit, close }) {
  const dialog = useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  const [id] = useState(() => crypto.randomUUID())
  const [destination, setDestination] = useState("")
  const [keepFund, setKeepFund] = useState(false)
  const [counted, setCounted] = useState("")
  const [amount, setAmount] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const target = registers.find(s => s.id === destination)
  const cash = cents(active.expected_cash)
  const available = keepFund ? cents(counted) : cash
  const total = keepFund ? available - cents(amount) : cents(amount)
  const compatible = !pool || active.supports_opening_transfer
  const valid = compatible && amount !== "" && (pool || target) && total > 0 && total <= available

  async function submit(e) {
    e.preventDefault()
    if (busy || !valid) return
    setBusy(true)
    setError("")
    try {
      await onSubmit(pool ? {
        session_id: active.id, reviewed_cash: active.expected_cash, change_left: ((available - total) / 100).toFixed(2),
        counted_cash: keepFund ? counted : undefined, reason: e.currentTarget.elements.reason.value.trim(),
      } : {
        transfer_id: id, destination,
        sources: [{ session_id: active.id, amount }],
        reason: e.currentTarget.elements.reason.value.trim(),
      })
      dialog.current.close()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return <dialog ref={dialog} onClose={close} onCancel={e => busy && e.preventDefault()}
    aria-labelledby="transfer-title"
    className="m-auto w-[min(94vw,540px)] overflow-hidden rounded-2xl border bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
    <form onSubmit={submit} className="text-sm">
      <header className="flex items-center gap-3 border-b px-5 py-4">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
          {pool ? <ArrowUpFromLine size={19}/> : <ArrowLeftRight size={19}/>}
        </div>
        <div className="min-w-0 flex-1">
          <h1 id="transfer-title" className="text-lg font-semibold tracking-tight">
            {pool ? "Retirar efectivo" : "Transferir efectivo"}
          </h1>
          <p className="text-xs text-slate-600">
            {pool ? "Registrá una salida a caja fuerte, banco u otro destino. La jornada sigue abierta." : "Mové efectivo entre cajas abiertas sin modificar las ventas."}
          </p>
        </div>
        <button type="button" aria-label="Cerrar" disabled={busy}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          onClick={() => dialog.current.close()}><X size={18}/></button>
      </header>

      <div className="grid gap-4 px-5 py-5">
        <div className="flex items-center justify-between gap-2 rounded-xl border bg-slate-50 px-3.5 py-2.5 text-xs">
          <span className="font-medium text-slate-600">{active.name} · Efectivo calculado</span>
          <strong className="text-sm tabular-nums text-slate-900">{ars(active.expected_cash)}</strong>
        </div>
        {!pool && <label>Caja de destino
          <select className="field" required value={destination} onChange={e => setDestination(e.target.value)}>
            <option disabled value="">Elegí una caja</option>
            {registers.filter(s => s.id !== active.id).map(s =>
              <option key={s.id} value={s.id}>{s.name} · {ars(s.expected_cash)}</option>)}
          </select>
        </label>}
        {pool && <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          {["Indicar retiro", "Dejar un fondo"].map((label, index) => <button key={label} type="button"
            aria-pressed={keepFund === Boolean(index)}
            className="rounded-lg py-2 font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs"
            onClick={() => { setKeepFund(Boolean(index)); setAmount(""); setCounted("") }}>{label}</button>)}
        </div>}
        {keepFund && <label>Efectivo contado antes del retiro
          <input type="number" required min="0" step="0.01" className="field tabular-nums" placeholder="$ 0,00"
            value={counted} onChange={e => setCounted(e.target.value)}/>
        </label>}
        <label>{keepFund ? "Fondo a conservar" : pool ? "Importe a retirar" : "Importe a transferir"}
          <input type="number" required min={keepFund ? "0" : "0.01"} step="0.01" max={available / 100}
            className="field tabular-nums" placeholder="$ 0" value={amount} onChange={e => setAmount(e.target.value)}/>
        </label>
        <label>{pool ? "Destino o motivo" : "Motivo (opcional)"}
          <input name="reason" required={pool} className="field" placeholder={pool ? "Ej. Depósito bancario" : ""} maxLength={80}/>
        </label>
        {!compatible && <p role="alert" className="text-xs text-amber-900">Actualizá el servidor para registrar retiros.</p>}
        <div aria-live="polite" className="rounded-xl border border-teal-200 bg-teal-50/70 p-3.5 text-xs text-teal-950">
          <p className="flex justify-between text-sm font-semibold">{pool ? "Total a retirar" : "Total a mover"}<span className="tabular-nums">{valid ? ars(total / 100) : "—"}</span></p>
          {valid && <p className="mt-1">Quedan <strong>{ars((available - total) / 100)}</strong> en {active.name}</p>}
          {pool && counted !== "" && available !== cash && <p className="mt-2 text-amber-900">
            {available < cash ? "Faltante" : "Sobrante"} de {ars(Math.abs(available - cash) / 100)}. La diferencia se mantiene para el cierre.
          </p>}
          {valid && target && <p className="mt-1">Saldo final en {target.name} · <strong className="tabular-nums">{ars((cents(target.expected_cash) + total) / 100)}</strong></p>}
        </div>
        {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
      </div>

      <footer className="flex justify-end gap-2 border-t bg-slate-50/60 px-5 py-3">
        <button type="button" className="secondary" disabled={busy} onClick={() => dialog.current.close()}>Cancelar</button>
        <button className="primary disabled:opacity-50" disabled={!valid || busy}>{pool ? "Confirmar retiro" : "Confirmar transferencia"}</button>
      </footer>
    </form>
  </dialog>
}
