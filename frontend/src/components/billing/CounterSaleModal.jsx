import SearchPicker from "../SearchPicker"
import React, { useEffect, useId, useMemo, useRef, useState } from "react"
import { Check, Percent, Plus, ShoppingBag, Tag, Trash2, User, UserRoundX, Wallet, X } from "lucide-react"
import {
  ars, computeDiscountPreview, formatDiscountRule, itemKindLabels, roundMoney,
} from "../../data/billing"
import PaymentSplitsEditor, {
  makePaymentRow, summarizePaymentRows,
} from "./PaymentSplitsEditor"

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

  const regularItems = useMemo(() => items.filter(i => i.kind !== "discount"), [items])
  const discountItems = useMemo(() => items.filter(i => i.kind === "discount"), [items])
  const itemsById = useMemo(() => new Map(items.map(i => [i.id, i])), [items])

  const [clientMode, setClientMode] = useState(lockedClient ? "registered" : "anonymous")
  const [ownerId, setOwnerId] = useState(lockedClient?.id || "")
  const [recipientName, setRecipientName] = useState("")
  const [lines, setLines] = useState(() => [{
    item_id: "",
    description: "",
    quantity: "1",
    unit_price: "",
  }])
  const [discounts, setDiscounts] = useState([])
  const [selectedDiscountId, setSelectedDiscountId] = useState("")

  const [collectNow, setCollectNow] = useState(true)
  const [issueDoc, setIssueDoc] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const selectedClient = lockedClient || (ownerId ? clients.find(c => c.id === ownerId) : null)
  const isAnonymous = !lockedClient && clientMode === "anonymous"

  const subtotalBeforeDiscounts = useMemo(() => {
    return lines.reduce((sum, l) => {
      const sub = roundMoney(Number(l.quantity || 0) * Number(l.unit_price || 0))
      return roundMoney(sum + Math.max(0, sub))
    }, 0)
  }, [lines])

  const resolvedDiscounts = useMemo(() => {
    return discounts.map(d => {
      const item = itemsById.get(d.item_id)
      if (!item) return { ...d, computed: roundMoney(Number(d.amount || 0)) }
      if (d.manual) return { ...d, computed: roundMoney(Number(d.amount || 0)) }
      const preview = computeDiscountPreview(item, lines, itemsById)
      return { ...d, computed: preview.amount, scopeLabel: preview.scopeLabel, base: preview.base }
    })
  }, [discounts, lines, itemsById])

  const discountTotal = useMemo(
    () => resolvedDiscounts.reduce((sum, d) => roundMoney(sum + Math.max(0, d.computed)), 0),
    [resolvedDiscounts]
  )
  const total = roundMoney(Math.max(0, subtotalBeforeDiscounts - discountTotal))

  const [paymentRows, setPaymentRows] = useState(() => [makePaymentRow("Efectivo", "", "")])
  const [paymentsTouched, setPaymentsTouched] = useState(false)

  useEffect(() => {
    if (!paymentsTouched) {
      setPaymentRows([makePaymentRow("Efectivo", total > 0 ? String(total) : "", "")])
    }
  }, [total, paymentsTouched])

  const handlePaymentRowsChange = updater => {
    setPaymentsTouched(true)
    setPaymentRows(updater)
  }

  const { validRows: plannedPayments, plannedTotal, overpaid } = useMemo(
    () => summarizePaymentRows(paymentRows, total),
    [paymentRows, total]
  )

  function pickItem(index, itemId) {
    const found = regularItems.find(i => i.id === itemId)
    setLines(rows => rows.map((row, i) => i === index ? {
      ...row,
      item_id: itemId,
      description: found ? found.name : "",
      unit_price: found ? String(found.current_price) : "",
    } : row))
  }

  function addRow() {
    setLines(rows => [...rows, {
      item_id: "",
      description: "",
      quantity: "1",
      unit_price: "",
    }])
  }

  function addDiscountRow() {
    const targetId = selectedDiscountId || discountItems[0]?.id
    if (!targetId) return
    const item = itemsById.get(targetId)
    if (!item) return
    const preview = computeDiscountPreview(item, lines, itemsById)
    setDiscounts(current => [
      ...current,
      {
        key: `disc-${Date.now()}-${Math.random()}`,
        item_id: item.id,
        description: item.name,
        amount: preview.amount > 0 ? String(preview.amount) : "",
        manual: item.discount_percent == null,
      },
    ])
    setSelectedDiscountId("")
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!isAnonymous && !ownerId) {
      setError("Buscá y seleccioná un cliente, o elegí Consumidor final (sin cliente).")
      return
    }
    const validLines = lines.filter(l => l.item_id && Number(l.quantity) > 0 && l.unit_price !== "")
    if (!validLines.length) {
      setError("Agregá al menos un producto o servicio del catálogo.")
      return
    }
    if (discountTotal > subtotalBeforeDiscounts) {
      setError("Los descuentos no pueden superar el subtotal de la venta.")
      return
    }
    if (collectNow && overpaid) {
      setError("La suma de los medios de pago supera el total de la venta.")
      return
    }

    setBusy(true)
    setError("")
    try {
      const payloadLines = [
        ...validLines.map(l => ({
          item_id: l.item_id,
          description: l.description.trim(),
          quantity: l.quantity,
          unit_price: l.unit_price,
        })),
        ...resolvedDiscounts
          .filter(d => d.item_id && d.computed > 0)
          .map(d => ({
            item_id: d.item_id,
            description: d.description.trim(),
            quantity: "1",
            unit_price: d.computed.toFixed(2),
          })),
      ]

      const body = {
        owner_id: isAnonymous ? null : ownerId,
        recipient: isAnonymous ? recipientName.trim() : "",
        lines: payloadLines,
        close: collectNow,
        issue_internal_document: collectNow && issueDoc,
      }
      if (collectNow && plannedPayments.length) {
        body.payments = plannedPayments
      }
      await onSubmit(body)
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const clientOptions = useMemo(
    () => clients.map(c => ({
      id: c.id,
      title: c.full_name,
      detail: [c.phone, c.document ? `DNI ${c.document}` : "", c.pets_count === 0 ? "Mostrador" : ""].filter(Boolean).join(" · "),
      keywords: [c.email, c.document, c.phone].filter(Boolean).join(" "),
    })),
    [clients]
  )

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto max-h-none w-[min(96vw,1100px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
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
              Vendé rápido a Consumidor final sin registrar cliente, o asociá la compra a un cliente existente.
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={19}/></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50/50 px-4 py-5 sm:px-6">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start">
            {/* COLUMNA IZQUIERDA: CLIENTE + ÍTEMS + DESCUENTOS + MEDIOS DE PAGO */}
            <div className="min-w-0 space-y-4">
              <div className="space-y-3 rounded-xl border bg-white p-4">
                {lockedClient ? (
                  <div className="text-xs text-slate-700">
                    <span className="font-medium text-slate-500">Cliente:</span>{" "}
                    <strong className="text-sm text-slate-900">{lockedClient.full_name}</strong>
                    {lockedClient.phone && <span className="text-slate-500"> · {lockedClient.phone}</span>}
                    {lockedClient.document && <span className="text-slate-500"> · DNI {lockedClient.document}</span>}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">Cliente</span>
                      <div className="flex flex-wrap rounded-lg bg-slate-100 p-1">
                        <button
                          type="button"
                          aria-pressed={isAnonymous}
                          onClick={() => { setClientMode("anonymous"); setOwnerId(""); setError("") }}
                          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium text-slate-700 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                          <UserRoundX size={13}/>Consumidor final (sin cliente)
                        </button>
                        <button
                          type="button"
                          aria-pressed={!isAnonymous}
                          onClick={() => { setClientMode("registered"); setError("") }}
                          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium text-slate-700 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                          <User size={13}/>Asociar a cliente
                        </button>
                      </div>
                    </div>

                    {isAnonymous ? (
                      <div className="grid gap-2 sm:grid-cols-[1fr_240px] sm:items-center">
                        <p className="text-xs text-slate-600">
                          Venta rápida de mostrador como <strong>Consumidor final</strong>, sin crear ficha en Clientes.
                        </p>
                        <input
                          aria-label="Nombre para comprobante (opcional)"
                          className="field py-1.5 text-xs"
                          value={recipientName}
                          onChange={e => setRecipientName(e.target.value)}
                          placeholder="Nombre en comprobante (opcional)"
                        />
                      </div>
                    ) : (
                      <SearchPicker
                        id={idPrefix + "-client"}
                        label="Cliente"
                        placeholder="Buscar cliente por nombre, teléfono o DNI…"
                        options={clientOptions}
                        value={ownerId}
                        onChange={id => { setOwnerId(id); setError("") }}
                      />
                    )}
                  </>
                )}
              </div>

              {/* Ítems y descuentos */}
              <section className="space-y-4 rounded-xl border bg-white p-4 sm:p-5">
                {!regularItems.length && (
                  <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                    Todavía no hay ítems en el catálogo. Cargá productos o servicios primero en Catálogo.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">Productos / servicios</span>
                  <button type="button" disabled={!regularItems.length} onClick={addRow}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline disabled:opacity-50">
                    <Plus size={14}/>Agregar renglón
                  </button>
                </div>

                <div className="space-y-2.5">
                  {lines.map((line, idx) => {
                    const sub = roundMoney(Number(line.quantity || 0) * Number(line.unit_price || 0))
                    return (
                      <div key={idx} className="grid gap-2 sm:grid-cols-[minmax(0,1.6fr)_76px_115px_auto] sm:items-end">
                        <div>
                          <label htmlFor={`${idPrefix}-item-${idx}`} className={idx > 0 ? "block text-[11px] font-medium text-slate-600 sm:sr-only" : "block text-[11px] font-medium text-slate-600"}>
                            Ítem del catálogo
                          </label>
                          <select id={`${idPrefix}-item-${idx}`} required className="field py-1.5 text-xs"
                            value={line.item_id} onChange={e => pickItem(idx, e.target.value)}>
                            <option value="">Seleccionar producto o servicio…</option>
                            {regularItems.map(it => (
                              <option key={it.id} value={it.id}>
                                {it.name} ({itemKindLabels[it.kind]?.[0] || it.kind} · {it.code}) · {ars(it.current_price)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor={`${idPrefix}-qty-${idx}`} className={idx > 0 ? "block text-[11px] font-medium text-slate-600 sm:sr-only" : "block text-[11px] font-medium text-slate-600"}>Cant.</label>
                          <input id={`${idPrefix}-qty-${idx}`} required type="number" step="0.001" min="0.001"
                            className="field py-1.5 text-xs tabular-nums" value={line.quantity}
                            onChange={e => setLines(rows => rows.map((r, i) => i === idx ? { ...r, quantity: e.target.value } : r))}/>
                        </div>
                        <div>
                          <label htmlFor={`${idPrefix}-price-${idx}`} className={idx > 0 ? "block text-[11px] font-medium text-slate-600 sm:sr-only" : "block text-[11px] font-medium text-slate-600"}>Precio unit.</label>
                          <input id={`${idPrefix}-price-${idx}`} required type="number" step="0.01" min="0"
                            className="field py-1.5 text-xs tabular-nums" value={line.unit_price}
                            placeholder="0"
                            onChange={e => setLines(rows => rows.map((r, i) => i === idx ? { ...r, unit_price: e.target.value } : r))}/>
                        </div>
                        <div className="flex h-10 items-center justify-between gap-2 sm:justify-end">
                          <span className="min-w-14 text-right text-xs font-semibold tabular-nums text-slate-800">{ars(sub)}</span>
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
                </div>

                {/* Descuentos */}
                {!!discountItems.length && (
                  <div className="space-y-2.5 border-t pt-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                        <Percent size={13}/>Descuentos
                      </span>
                      <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                        <select
                          aria-label="Elegir descuento del catálogo"
                          className="field w-full sm:w-64 text-xs"
                          value={selectedDiscountId}
                          onChange={e => setSelectedDiscountId(e.target.value)}>
                          <option value="">Elegir descuento…</option>
                          {discountItems.map(d => {
                            const prev = computeDiscountPreview(d, lines, itemsById)
                            return (
                              <option key={d.id} value={d.id}>
                                {d.name} ({formatDiscountRule(d)}){prev.amount > 0 ? ` → −${ars(prev.amount)}` : ""}
                              </option>
                            )
                          })}
                        </select>
                        <button type="button" disabled={!selectedDiscountId} onClick={addDiscountRow}
                          className="secondary shrink-0 border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50">
                          <Tag size={12}/>Aplicar
                        </button>
                      </div>
                    </div>

                    {resolvedDiscounts.map(d => (
                      <div key={d.key}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50/70 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold text-emerald-950">{d.description}</p>
                          {d.scopeLabel && !d.manual && (
                            <p className="text-[11px] text-emerald-800">
                              Sobre {d.scopeLabel} ({ars(d.base || 0)})
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            aria-label={"Importe de " + d.description}
                            type="number"
                            step="0.01"
                            min="0.01"
                            className="field w-28 py-1 text-right text-xs tabular-nums"
                            value={d.manual ? d.amount : String(d.computed)}
                            onChange={e => setDiscounts(curr => curr.map(row =>
                              row.key === d.key ? { ...row, amount: e.target.value, manual: true } : row
                            ))}
                          />
                          <button type="button" aria-label="Quitar descuento"
                            onClick={() => setDiscounts(curr => curr.filter(row => row.key !== d.key))}
                            className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700">
                            <Trash2 size={14}/>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Medios de pago abajo */}
              <section className="space-y-3 rounded-xl border bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                    <Wallet size={17} className="text-teal-700"/>Medios de pago
                  </h2>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input type="checkbox" checked={collectNow} onChange={e => setCollectNow(e.target.checked)}/>
                    Cerrar y cobrar ahora
                  </label>
                </div>

                {collectNow ? (
                  <PaymentSplitsEditor
                    rows={paymentRows}
                    setRows={handlePaymentRowsChange}
                    balance={total}
                    idPrefix={idPrefix + "-split"}
                    disabled={busy}
                  />
                ) : (
                  <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                    Quedará guardada en <strong>Comandas</strong> abiertas para seguir cargando ítems y facturar después.
                  </p>
                )}
              </section>
            </div>

            {/* COLUMNA DERECHA: RESUMEN Y CONFIRMACIÓN */}
            <aside className="space-y-4 rounded-xl border bg-white p-4 sm:p-5 lg:sticky lg:top-0">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Resumen de la {collectNow ? "venta" : "comanda"}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  {isAnonymous
                    ? (recipientName.trim() ? `Consumidor final · ${recipientName.trim()}` : "Consumidor final (sin cliente)")
                    : selectedClient
                      ? selectedClient.full_name
                      : "Seleccioná un cliente a la izquierda"}
                </p>
              </div>
              <dl className="space-y-2 text-sm">
                <div className="flex items-center justify-between text-slate-600">
                  <dt>Subtotal ítems</dt>
                  <dd className="font-medium tabular-nums text-slate-900">{ars(subtotalBeforeDiscounts)}</dd>
                </div>
                {discountTotal > 0 && (
                  <div className="flex items-center justify-between text-emerald-800">
                    <dt>Descuentos</dt>
                    <dd className="font-semibold tabular-nums">−{ars(discountTotal)}</dd>
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t pt-2.5">
                  <dt className="font-semibold text-slate-900">Total</dt>
                  <dd className="text-2xl font-bold tabular-nums text-slate-950">{ars(total)}</dd>
                </div>
                {collectNow && (
                  <div className="flex items-center justify-between rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-950">
                    <dt className="font-semibold">A cobrar ({plannedPayments.length} {plannedPayments.length === 1 ? "medio" : "medios"})</dt>
                    <dd className="font-bold tabular-nums">{ars(plannedTotal)}</dd>
                  </div>
                )}
              </dl>

              {collectNow && (
                <label className="flex cursor-pointer items-start gap-2 border-t pt-3 text-xs text-slate-700">
                  <input type="checkbox" checked={issueDoc} onChange={e => setIssueDoc(e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 rounded"/>
                  <span>Emitir <strong>Comprobante interno X</strong> automáticamente (no válido como factura)</span>
                </label>
              )}

              <button
                type="submit"
                disabled={busy || !regularItems.length || (!isAnonymous && !ownerId) || total <= 0 || (collectNow && overpaid)}
                className="primary w-full justify-center py-2.5 text-sm font-semibold disabled:opacity-50">
                <Check size={16}/>
                {busy
                  ? "Guardando…"
                  : collectNow
                    ? plannedPayments.length
                      ? `Facturar y cobrar ${ars(plannedTotal)}`
                      : "Facturar (saldo pendiente)"
                    : "Guardar como comanda abierta"}
              </button>
            </aside>
          </div>
        </div>

        <footer className="shrink-0 space-y-2 border-t bg-white px-4 py-3 sm:px-6">
          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          </div>
        </footer>
      </form>
    </dialog>
  )
}
