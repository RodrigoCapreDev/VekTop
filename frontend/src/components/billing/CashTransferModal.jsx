import React, { useEffect, useRef, useState } from "react"
import { ars } from "../../data/billing"

const cents = value => Math.round(Number(value || 0) * 100)

export default function CashTransferModal({ registers, active, pool, onSubmit, close }) {
  const dialog = useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  const [id] = useState(() => crypto.randomUUID())
  const [destination, setDestination] = useState("")
  const [amount, setAmount] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const target = registers.find(s => s.id === destination)
  const cash = cents(active.expected_cash)
  const total = pool ? cash - cents(amount) : cents(amount)
  const valid = amount !== "" && (pool || target) && total > 0 && total <= cash

  async function submit(e) {
    e.preventDefault()
    if (busy || !valid) return
    setBusy(true)
    setError("")
    try {
      await onSubmit(pool ? {
        session_id: active.id, reviewed_cash: active.expected_cash, change_left: amount,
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
    aria-labelledby="transfer-title" className="panel m-auto w-[min(94vw,540px)] backdrop:bg-slate-900/30">
    <form onSubmit={submit} className="grid gap-4 text-sm">
      <div>
        <h2 id="transfer-title" className="text-xl font-semibold">{pool ? "Hacer pozo" : "Transferir efectivo"}</h2>
        <p className="mt-1 text-slate-600">{pool ? "Dejá cambio para mañana y retirá el resto. La caja sigue abierta hasta que confirmes el cierre." : "Mové efectivo entre cajas sin modificar las ventas."}</p>
      </div>
      <div className="flex justify-between gap-2 font-semibold"><span>{active.name} · Efectivo calculado</span>{ars(active.expected_cash)}</div>
      {!pool && <label>Caja de destino
        <select className="field" required value={destination} onChange={e => setDestination(e.target.value)}>
          <option disabled value="">Elegí una caja</option>
          {registers.filter(s => s.id !== active.id).map(s =>
            <option key={s.id} value={s.id}>{s.name} · {ars(s.expected_cash)}</option>)}
        </select>
      </label>}
      <label>{pool ? "Cambio para mañana" : "Importe a transferir"}
        <input type="number" required min={pool ? "0" : "0.01"} step="0.01" max={active.expected_cash}
          className="field" placeholder="$ 0" value={amount} onChange={e => setAmount(e.target.value)}/>
      </label>
      {!pool && <input name="reason" aria-label="Motivo" className="field" placeholder="Motivo (opcional)" maxLength={80}/>}
      <div aria-live="polite" className="rounded-xl bg-teal-50 p-4 text-teal-950">
        <p className="flex justify-between font-semibold">{pool ? "Retirar para el pozo" : "Total a mover"}<span>{valid ? ars(total / 100) : "—"}</span></p>
        {valid && <p className="mt-1">Quedan {ars((cash - total) / 100)} en {active.name}</p>}
        {valid && target && <p className="mt-1">Saldo final en {target.name} · {ars((cents(target.expected_cash) + total) / 100)}</p>}
      </div>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <footer className="flex justify-end gap-2">
        <button type="button" className="secondary" disabled={busy} onClick={() => dialog.current.close()}>Cancelar</button>
        <button className="primary disabled:opacity-50" disabled={!valid || busy}>{pool ? "Confirmar pozo" : "Confirmar transferencia"}</button>
      </footer>
    </form>
  </dialog>
}
