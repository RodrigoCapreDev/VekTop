import React, { useEffect, useId, useRef, useState } from "react"
import { Check, Plus, ShoppingBag, Trash2, X } from "lucide-react"
import { ars, paymentMethods } from "../../data/billing"

export default function CounterSaleModal({
  clients = [],
  items = [],
  lockedClient = null,
  onSubmit,
  close,
}) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const [ownerId, setOwnerId] = useState(lockedClient?.id || clients[0]?.id || "")
  const [lines, setLines] = useState(() => {
    const firstProduct = items.find(i => i.kind === "product") || items[0]
    return [{
      item_id: firstProduct?.id || "",
      description: firstProduct?.name || "",
      quantity: "1",
      unit_price: firstProduct ? String(firstProduct.current_price) : "",
    }]
  })
  const [collectNow, setCollectNow] = useState(true)
  const [method, setMethod] = useState("Efectivo")
  const [payAmount, setPayAmount] = useState("")
  const [reference, setReference] = useState("")
  const [issueDoc, setIssueDoc] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const total = lines.reduce((sum, l) => {
    const q = Number(l.quantity || 0)
    const p = Number(l.unit_price || 0)
    return sum + Math.round(q * p * 100) / 100
  }, 0)

  function pickItem(index, itemId) {
    const found = items.find(i => i.id === itemId)
    setLines(rows => rows.map((row, i) => i === index ? {
      ...row,
      item_id: itemId,
      description: found ? found.name : row.description,
      unit_price: found ? String(found.current_price) : row.unit_price,
    } : row))
  }

  function addRow() {
    const fallback = items.find(i => i.kind === "product") || items[0]
    setLines(rows => [...rows, {
      item_id: fallback?.id || "",
      description: fallback?.name || "",
      quantity: "1",
      unit_price: fallback ? String(fallback.current_price) : "",
    }])
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!ownerId) {
      setError("Seleccioná un cliente.")
      return
    }
    const validLines = lines.filter(l => l.item_id && Number(l.quantity) > 0 && l.unit_price !== "")
    if (!validLines.length) {
      setError("Agregá al menos un producto o servicio del catálogo.")
      return
    }
    setBusy(true)
    setError("")
    try {
      const body = {
        owner_id: ownerId,
        lines: validLines.map(l => ({
          item_id: l.item_id,
          description: l.description.trim(),
          quantity: l.quantity,
          unit_price: l.unit_price,
        })),
        close: collectNow,
        issue_internal_document: collectNow && issueDoc,
      }
      if (collectNow) {
        body.payment = {
          method,
          amount: payAmount.trim() ? payAmount.trim() : null,
          reference: reference.trim(),
        }
      }
      await onSubmit(body)
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto max-h-none w-[min(96vw,740px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <form onSubmit={handleSubmit} className="flex max-h-[92dvh] flex-col text-sm">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-4 sm:px-6">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <ShoppingBag size={20}/>
          </div>
          <div className="min-w-0 flex-1">
            <h1 id={idPrefix + "-title"} className="text-lg font-semibold tracking-tight sm:text-xl">
              Nueva venta de mostrador
            </h1>
            <p className="text-xs text-slate-600">
              Farmacia, alimentos o servicios directos para cualquier cliente (con o sin mascota).
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={19}/></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
          {lockedClient ? (
            <div className="rounded-xl border bg-slate-50 px-4 py-3 text-xs text-slate-700">
              <span className="font-medium text-slate-500">Cliente:</span>{" "}
              <strong className="text-slate-900">{lockedClient.full_name}</strong>
              {lockedClient.phone && <span className="text-slate-500"> · {lockedClient.phone}</span>}
              {lockedClient.document && <span className="text-slate-500"> · DNI {lockedClient.document}</span>}
            </div>
          ) : (
            <div>
              <label htmlFor={idPrefix + "-client"} className="block font-medium">Cliente</label>
              <select id={idPrefix + "-client"} required autoFocus className="field"
                value={ownerId} onChange={e => setOwnerId(e.target.value)}>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} · {c.phone}{c.pets_count === 0 ? " (Mostrador)" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!items.length && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Todavía no hay ítems en el catálogo. Cargá productos o servicios primero en Catálogo.
            </p>
          )}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">Productos / servicios</span>
              <button type="button" disabled={!items.length} onClick={addRow}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline disabled:opacity-50">
                <Plus size={14}/>Agregar renglón
              </button>
            </div>

            {lines.map((line, idx) => {
              const sub = Math.round(Number(line.quantity || 0) * Number(line.unit_price || 0) * 100) / 100
              return (
                <div key={idx} className="grid gap-2 rounded-xl border bg-slate-50/70 p-3 sm:grid-cols-[1.5fr_76px_110px_auto] sm:items-end">
                  <div>
                    <label htmlFor={`${idPrefix}-item-${idx}`} className="block text-[11px] font-medium text-slate-600">
                      Ítem del catálogo
                    </label>
                    <select id={`${idPrefix}-item-${idx}`} required className="field py-1.5 text-xs"
                      value={line.item_id} onChange={e => pickItem(idx, e.target.value)}>
                      <option value="">Seleccionar…</option>
                      {items.map(it => (
                        <option key={it.id} value={it.id}>
                          {it.name} ({it.code}) · {ars(it.current_price)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`${idPrefix}-qty-${idx}`} className="block text-[11px] font-medium text-slate-600">Cant.</label>
                    <input id={`${idPrefix}-qty-${idx}`} required type="number" step="0.001" min="0.001"
                      className="field py-1.5 text-xs tabular-nums" value={line.quantity}
                      onChange={e => setLines(rows => rows.map((r, i) => i === idx ? { ...r, quantity: e.target.value } : r))}/>
                  </div>
                  <div>
                    <label htmlFor={`${idPrefix}-price-${idx}`} className="block text-[11px] font-medium text-slate-600">Precio unit.</label>
                    <input id={`${idPrefix}-price-${idx}`} required type="number" step="0.01" min="0"
                      className="field py-1.5 text-xs tabular-nums" value={line.unit_price}
                      onChange={e => setLines(rows => rows.map((r, i) => i === idx ? { ...r, unit_price: e.target.value } : r))}/>
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <span className="text-xs font-semibold tabular-nums text-slate-800">{ars(sub)}</span>
                    {lines.length > 1 && (
                      <button type="button" aria-label="Quitar renglón"
                        onClick={() => setLines(rows => rows.filter((_, i) => i !== idx))}
                        className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700">
                        <Trash2 size={14}/>
                      </button>
                    )}
                  </div>
                </div>
              )
            })}

            <div className="flex items-center justify-between rounded-xl border border-teal-100 bg-teal-50/60 px-4 py-3">
              <span className="font-medium text-teal-900">{collectNow ? "Total de la venta" : "Total de la comanda"}</span>
              <strong className="text-lg tabular-nums text-teal-950">{ars(total)}</strong>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border p-4">
            <label className="flex items-center gap-2 font-medium text-slate-900">
              <input type="checkbox" checked={collectNow} onChange={e => setCollectNow(e.target.checked)}/>
              Cerrar y cobrar como venta ahora
            </label>
            {!collectNow && (
              <p className="text-xs text-slate-600">
                Quedará guardada en <strong>Comandas</strong> abiertas hasta que la cierres y la pases a venta.
              </p>
            )}
            {collectNow && (
              <div className="space-y-3 pt-1">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor={idPrefix + "-method"} className="block text-xs font-medium text-slate-700">Medio de pago</label>
                    <select id={idPrefix + "-method"} className="field" value={method} onChange={e => setMethod(e.target.value)}>
                      {paymentMethods.map(m => <option key={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={idPrefix + "-amt"} className="block text-xs font-medium text-slate-700">
                      Importe recibido (ARS)
                    </label>
                    <input id={idPrefix + "-amt"} type="number" step="0.01" min="0.01"
                      className="field tabular-nums" value={payAmount}
                      onChange={e => setPayAmount(e.target.value)}
                      placeholder={total ? String(total) + " (total)" : "Total"}/>
                  </div>
                  <div>
                    <label htmlFor={idPrefix + "-ref"} className="block text-xs font-medium text-slate-700">Referencia / lote</label>
                    <input id={idPrefix + "-ref"} className="field" value={reference}
                      onChange={e => setReference(e.target.value)} placeholder="Opcional"/>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={issueDoc} onChange={e => setIssueDoc(e.target.checked)}/>
                  Emitir Comprobante interno X automáticamente (no válido como factura)
                </label>
              </div>
            )}
          </div>
        </div>

        <footer className="shrink-0 space-y-2 border-t bg-white px-4 py-3 sm:px-6">
          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
            <button type="submit" disabled={busy || !items.length || !ownerId} className="primary disabled:opacity-50">
              <Check size={16}/>
              {busy ? "Guardando…" : collectNow ? "Registrar venta y cobro" : "Guardar como comanda abierta"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  )
}
