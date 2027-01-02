import SearchPicker from "../SearchPicker"
import { searchClients } from "../../data/remoteSearch"
import React, { useEffect, useId, useMemo, useRef, useState } from "react"
import { Check, Percent, ShoppingBag, Tag, Trash2, User, UserRoundX, Wallet, X } from "lucide-react"
import {
  ars, computeDiscountPreview, formatDiscountRule, itemBadge, itemKindLabels, roundMoney,
} from "../../data/billing"
import PaymentSplitsEditor, {
  makePaymentRow, summarizePaymentRows,
} from "./PaymentSplitsEditor"

const editableMoney = value => {
  if (value === "" || value == null) return ""
  const num = Number(value)
  if (Number.isNaN(num)) return String(value)
  return num % 1 === 0 ? String(num) : num.toFixed(2)
}

export default function CounterSaleModal({
  clients = [],
  items = [],
  lockedClient = null,
  patient = null,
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
  const [pickedClient, setPickedClient] = useState(null)
  const [recipientName, setRecipientName] = useState("")
  const [lines, setLines] = useState([])
  const [discounts, setDiscounts] = useState([])
  const [selectedDiscountId, setSelectedDiscountId] = useState("")

  const [collectNow, setCollectNow] = useState(!patient)
  const [issueDoc, setIssueDoc] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const selectedClient =
    lockedClient ||
    (ownerId ? clients.find(c => c.id === ownerId) || (pickedClient?.id === ownerId ? pickedClient : null) : null)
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

  function addItemFromPicker(itemId) {
    if (!itemId) return
    const found = regularItems.find(i => i.id === itemId)
    if (!found) return
    setError("")
    setLines(rows => {
      const existingIdx = rows.findIndex(r => r.item_id === itemId)
      if (existingIdx >= 0) {
        return rows.map((r, idx) => idx === existingIdx
          ? { ...r, quantity: String(roundMoney(Number(r.quantity || 0) + 1)) }
          : r
        )
      }
      return [
        ...rows,
        {
          key: `line-${Date.now()}-${Math.random()}`,
          item_id: found.id,
          code: found.code,
          kind: found.kind,
          category: found.category,
          description: found.name,
          quantity: "1",
          unit_price: editableMoney(found.current_price),
        },
      ]
    })
  }

  const catalogOptions = useMemo(
    () => regularItems.map(it => {
      const [badgeLabel] = itemBadge(it)
      return {
        id: it.id,
        title: it.name,
        detail: `${badgeLabel} · ${it.code} · ${ars(it.current_price)}`,
        keywords: [it.code, badgeLabel, itemKindLabels[it.kind]?.[0] || it.kind].filter(Boolean).join(" "),
      }
    }),
    [regularItems]
  )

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
        ...(patient && { pet_id: patient.id }),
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
      className="m-auto max-h-none w-[min(96vw,1140px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <form onSubmit={handleSubmit} className="flex max-h-[92dvh] flex-col text-sm">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3 sm:px-5">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <ShoppingBag size={18}/>
          </div>
          <div className="min-w-0 flex-1">
            <h1 id={idPrefix + "-title"} className="text-base font-semibold tracking-tight sm:text-lg">
              {patient ? "Nueva comanda · " + patient.pet : "Nueva venta de mostrador"}
            </h1>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50/50 px-4 py-3.5 sm:px-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_310px] lg:items-start">
            {/* COLUMNA IZQUIERDA: CLIENTE + ÍTEMS + MEDIOS DE PAGO */}
            <div className="min-w-0 space-y-3">
              <div className="rounded-xl border bg-white px-3.5 py-2.5">
                {lockedClient ? (
                  <div className="text-xs text-slate-700">
                    <span className="font-medium text-slate-500">Cliente:</span>{" "}
                    <strong className="text-sm text-slate-900">{lockedClient.full_name}</strong>
                    {lockedClient.phone && <span className="text-slate-500"> · {lockedClient.phone}</span>}
                    {lockedClient.document && <span className="text-slate-500"> · DNI {lockedClient.document}</span>}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-start gap-2.5">
                    <div className="flex h-10 shrink-0 items-center rounded-lg bg-slate-100 p-1">
                      <button
                        type="button"
                        aria-pressed={isAnonymous}
                        onClick={() => { setClientMode("anonymous"); setOwnerId(""); setError("") }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-700 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                        <UserRoundX size={13}/>Consumidor final
                      </button>
                      <button
                        type="button"
                        aria-pressed={!isAnonymous}
                        onClick={() => { setClientMode("registered"); setError("") }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-700 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                        <User size={13}/>Asociar cliente
                      </button>
                    </div>
                    <div className="min-w-56 flex-1">
                      {isAnonymous ? (
                        <input
                          aria-label="Nombre para comprobante (opcional)"
                          spellCheck={false}
                          className="field h-10"
                          value={recipientName}
                          onChange={e => setRecipientName(e.target.value)}
                          placeholder="Nombre en comprobante (opcional, ej. Consumidor final)"
                        />
                      ) : (
                        <SearchPicker
                          id={idPrefix + "-client"}
                          label="Cliente"
                          requireQuery={!clients.length}
                          placeholder="Buscar cliente por nombre, teléfono o DNI…"
                          options={clientOptions}
                          onSearch={clients.length ? null : searchClients}
                          onSelectOption={opt => setPickedClient(opt?.raw || (opt ? { id: opt.id, full_name: opt.title } : null))}
                          value={ownerId}
                          onChange={id => { setOwnerId(id); setError("") }}
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Ítems y descuentos (planilla de venta tipo tabla) */}
              <section className="space-y-3 rounded-xl border bg-white p-3.5 sm:p-4">
                {!regularItems.length && (
                  <p className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">
                    Todavía no hay ítems en el catálogo. Cargá productos o servicios primero en Catálogo.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-semibold text-slate-900">Productos / servicios</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {lines.length + resolvedDiscounts.length}
                    </span>
                  </div>
                  {!!regularItems.length && (
                    <div className="min-w-60 flex-1">
                      <SearchPicker
                        id={idPrefix + "-add-item"}
                        label="Agregar producto o servicio"
                        placeholder="Buscar farmacia, alimento, vacuna, consulta o código…"
                        options={catalogOptions}
                        value=""
                        onChange={addItemFromPicker}
                      />
                    </div>
                  )}
                </div>

                <div tabIndex={0} role="region" aria-label="Planilla de productos y servicios"
                  className="overflow-x-auto rounded-xl border">
                  <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr className="border-b">
                        <th scope="col" className="px-3 py-2">Ítem</th>
                        <th scope="col" className="px-3 py-2">Rubro</th>
                        <th scope="col" className="px-3 py-2 text-right">Cant.</th>
                        <th scope="col" className="px-3 py-2 text-right">P. unit.</th>
                        <th scope="col" className="px-3 py-2 text-right">Subtotal</th>
                        <th scope="col" className="px-2 py-2 text-right"><span className="sr-only">Quitar</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {lines.map((line, idx) => {
                        const sub = roundMoney(Number(line.quantity || 0) * Number(line.unit_price || 0))
                        const [kLabel, kBadge] = itemBadge(line)
                        return (
                          <tr key={line.key || idx} className="hover:bg-slate-50/50">
                            <th scope="row" className="px-3 py-1.5 font-normal">
                              <p className="font-medium text-slate-900">{line.description}</p>
                              {line.code && <p className="font-mono text-[11px] text-slate-500">{line.code}</p>}
                            </th>
                            <td className="whitespace-nowrap px-3 py-1.5">
                              <span className={"inline-block rounded-full px-2 py-0.5 text-[11px] font-medium " + kBadge}>
                                {kLabel}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-1.5 text-right">
                              <input
                                aria-label={"Cantidad de " + line.description}
                                required
                                type="number"
                                step="0.001"
                                min="0.001"
                                className="field ml-auto min-h-8! h-8 w-16 px-2 py-1 text-right text-xs tabular-nums"
                                value={line.quantity}
                                onChange={e => setLines(rows => rows.map((r, i) => i === idx ? { ...r, quantity: e.target.value } : r))}
                              />
                            </td>
                            <td className="whitespace-nowrap px-3 py-1.5 text-right">
                              <input
                                aria-label={"Precio unitario de " + line.description}
                                required
                                type="number"
                                step="0.01"
                                min="0"
                                className="field ml-auto min-h-8! h-8 w-28 px-2.5 py-1 text-right text-xs tabular-nums sm:w-32"
                                value={line.unit_price}
                                onChange={e => setLines(rows => rows.map((r, i) => i === idx ? { ...r, unit_price: e.target.value } : r))}
                              />
                            </td>
                            <td className="whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums text-slate-900">
                              {ars(sub)}
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              <button type="button" aria-label={"Quitar " + line.description}
                                onClick={() => setLines(rows => rows.filter((_, i) => i !== idx))}
                                className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700">
                                <Trash2 size={14}/>
                              </button>
                            </td>
                          </tr>
                        )
                      })}

                      {resolvedDiscounts.map(d => (
                        <tr key={d.key} className="bg-emerald-50/50">
                          <th scope="row" className="px-3 py-1.5 font-normal">
                            <p className="flex items-center gap-1.5 font-medium text-emerald-950">
                              <Tag size={12} className="shrink-0 text-emerald-700"/>
                              {d.description}
                            </p>
                            {d.scopeLabel && !d.manual && (
                              <p className="text-[11px] text-emerald-800">
                                Sobre {d.scopeLabel} ({ars(d.base || 0)})
                              </p>
                            )}
                          </th>
                          <td className="whitespace-nowrap px-3 py-1.5">
                            <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                              Descuento
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-emerald-900">1</td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-right">
                            <input
                              aria-label={"Importe de " + d.description}
                              type="number"
                              step="0.01"
                              min="0.01"
                              className="field ml-auto min-h-8! h-8 w-28 px-2.5 py-1 text-right text-xs tabular-nums sm:w-32"
                              value={d.manual ? d.amount : editableMoney(d.computed)}
                              onChange={e => setDiscounts(curr => curr.map(row =>
                                row.key === d.key ? { ...row, amount: e.target.value, manual: true } : row
                              ))}
                            />
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums text-emerald-900">
                            −{ars(d.computed)}
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <button type="button" aria-label={"Quitar " + d.description}
                              onClick={() => setDiscounts(curr => curr.filter(row => row.key !== d.key))}
                              className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700">
                              <Trash2 size={14}/>
                            </button>
                          </td>
                        </tr>
                      ))}

                      {!lines.length && !resolvedDiscounts.length && (
                        <tr>
                          <td colSpan={6} className="px-4 py-5 text-center text-slate-500">
                            Todavía no agregaste productos ni servicios. Buscalos arriba para armar la venta.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Descuentos */}
                {!!discountItems.length && (
                  <div className="flex flex-wrap items-center gap-2 border-t pt-2.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                      <Percent size={13}/>Descuentos
                    </span>
                    <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                      <select
                        aria-label="Elegir descuento del catálogo"
                        className="field min-h-9! h-9 w-full sm:w-64 text-xs"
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
                      <button type="button" disabled={!selectedDiscountId || !lines.length} onClick={addDiscountRow}
                        className="secondary min-h-9! h-9 shrink-0 border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50">
                        <Tag size={12}/>Aplicar
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Medios de pago abajo */}
              <section className="space-y-2.5 rounded-xl border bg-white p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Wallet size={16} className="text-teal-700"/>{patient ? "Comanda abierta" : "Medios de pago"}
                  </h2>
                  {!patient && <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input type="checkbox" checked={collectNow} onChange={e => setCollectNow(e.target.checked)}/>
                    Cerrar y cobrar ahora
                  </label>}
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
                  <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                    Quedará guardada en <strong>Comandas</strong> abiertas para seguir cargando ítems y facturar después.
                  </p>
                )}
              </section>
            </div>

            {/* COLUMNA DERECHA: RESUMEN Y CONFIRMACIÓN */}
            <aside className="space-y-3.5 rounded-xl border bg-white p-4 lg:sticky lg:top-0">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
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
                <div className="flex items-baseline justify-between border-t pt-2">
                  <dt className="font-semibold text-slate-900">Total</dt>
                  <dd className="text-2xl font-bold tabular-nums text-slate-950">{ars(total)}</dd>
                </div>
                {collectNow && (
                  <div className="flex items-center justify-between rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-950">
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

              {error && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                  {error}
                </p>
              )}

              <div className="space-y-2 pt-0.5">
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
                <button
                  type="button"
                  className="secondary w-full justify-center text-xs"
                  onClick={() => ref.current.close()}>
                  Cancelar
                </button>
              </div>
            </aside>
          </div>
        </div>
      </form>
    </dialog>
  )
}
