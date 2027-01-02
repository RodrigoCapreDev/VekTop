import SearchPicker from "../SearchPicker"
import { searchClients } from "../../data/remoteSearch"
import React, { useEffect, useId, useMemo, useRef, useState } from "react"
import { ArrowUpRight, Check, Receipt, User, UserRoundX, Wallet, X } from "lucide-react"
import {
  ars, formatDateTime, orderKindLabels, roundMoney,
} from "../../data/billing"
import PaymentSplitsEditor, {
  makePaymentRow, summarizePaymentRows,
} from "./PaymentSplitsEditor"

export default function NewPaymentModal({
  clients = [],
  orders = [],
  onCreatePayment,
  onCheckoutOrder,
  onOpenOrder,
  close,
}) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const pendingCountByClient = useMemo(() => {
    const map = new Map()
    for (const o of orders) {
      if (o.owner_id && o.status !== "void" && Number(o.balance) > 0) {
        map.set(o.owner_id, (map.get(o.owner_id) || 0) + 1)
      }
    }
    return map
  }, [orders])

  const clientOptions = useMemo(() => {
    if (clients.length) {
      return clients.map(c => {
        const pending = pendingCountByClient.get(c.id) || 0
        return {
          id: c.id,
          title: c.full_name,
          detail: [
            c.phone,
            c.document ? `DNI ${c.document}` : "",
            pending ? `${pending} ${pending === 1 ? "operación con saldo" : "operaciones con saldo"}` : "",
          ].filter(Boolean).join(" · "),
          keywords: [c.email, c.document, c.phone].filter(Boolean).join(" "),
        }
      })
    }
    const seen = new Map()
    for (const o of orders) {
      if (o.owner_id && o.status !== "void" && Number(o.balance) > 0 && !seen.has(o.owner_id)) {
        const pending = pendingCountByClient.get(o.owner_id) || 0
        seen.set(o.owner_id, {
          id: o.owner_id,
          title: o.owner_name,
          detail: `${pending} ${pending === 1 ? "operación con saldo" : "operaciones con saldo"}`,
          raw: { id: o.owner_id, full_name: o.owner_name },
        })
      }
    }
    return [...seen.values()]
  }, [clients, orders, pendingCountByClient])

  // Arranca siempre vacío sin preseleccionar ningún cliente
  const [targetMode, setTargetMode] = useState("client") // "client" | "anonymous"
  const [ownerId, setOwnerId] = useState("")
  const [pickedClient, setPickedClient] = useState(null)
  const [orderId, setOrderId] = useState("")
  const [closeOpenOrder, setCloseOpenOrder] = useState(true)
  const [issueInternalDoc, setIssueInternalDoc] = useState(true)
  const [paymentRows, setPaymentRows] = useState(() => [makePaymentRow("Efectivo", "", "")])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const isAnonymous = targetMode === "anonymous"
  const selectedClient = !isAnonymous && ownerId
    ? clients.find(c => c.id === ownerId) || (pickedClient?.id === ownerId ? pickedClient : null)
    : null

  const pendingOrdersForTarget = useMemo(() => {
    if (isAnonymous) {
      return orders.filter(o => !o.owner_id && o.status !== "void" && Number(o.balance) > 0)
    }
    if (!ownerId) return []
    return orders.filter(o => o.owner_id === ownerId && o.status !== "void" && Number(o.balance) > 0)
  }, [orders, isAnonymous, ownerId])

  const selectedOrder = pendingOrdersForTarget.find(o => o.id === orderId) || null
  const freeAmount = !selectedOrder
  const targetBalance = selectedOrder ? Number(selectedOrder.balance) : 0

  const { validRows: plannedPayments, plannedTotal, remaining, overpaid } = useMemo(
    () => summarizePaymentRows(paymentRows, targetBalance, freeAmount),
    [paymentRows, targetBalance, freeAmount]
  )

  function switchMode(nextMode) {
    setTargetMode(nextMode)
    setOwnerId("")
    setOrderId("")
    setError("")
    setPaymentRows([makePaymentRow("Efectivo", "", "")])
  }

  function handleClientChange(nextOwnerId) {
    setOwnerId(nextOwnerId)
    setOrderId("")
    setError("")
    if (!nextOwnerId) {
      setPaymentRows([makePaymentRow("Efectivo", "", "")])
      return
    }
    const nextOrders = orders.filter(
      o => o.owner_id === nextOwnerId && o.status !== "void" && Number(o.balance) > 0
    )
    const first = nextOrders[0] || null
    setOrderId(first?.id || "")
    setPaymentRows([makePaymentRow("Efectivo", first ? String(first.balance) : "", "")])
  }

  function handleOrderPick(nextOrderId) {
    setOrderId(nextOrderId)
    setError("")
    const found = pendingOrdersForTarget.find(o => o.id === nextOrderId) || null
    setPaymentRows([makePaymentRow("Efectivo", found ? String(found.balance) : "", "")])
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!isAnonymous && !ownerId) {
      setError("Buscá y seleccioná un cliente, o elegí Consumidor final.")
      return
    }
    if (!plannedPayments.length) {
      setError("Ingresá al menos un medio de pago con importe mayor a cero.")
      return
    }
    if (!freeAmount && overpaid) {
      setError("La suma de los medios de pago supera el saldo pendiente de la operación.")
      return
    }

    setBusy(true)
    setError("")
    try {
      if (selectedOrder && onCheckoutOrder) {
        const shouldClose = selectedOrder.status === "open" && closeOpenOrder
        await onCheckoutOrder(selectedOrder.id, {
          close: shouldClose,
          payments: plannedPayments,
          issue_internal_document: Boolean(shouldClose && issueInternalDoc),
          recipient: selectedClient?.full_name || selectedOrder.owner_name || "Consumidor final",
        })
      } else {
        for (const p of plannedPayments) {
          await onCreatePayment({
            owner_id: isAnonymous ? null : ownerId,
            amount: p.amount,
            method: p.method,
            reference: p.reference,
            order_id: selectedOrder?.id || null,
          })
        }
      }
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const isClosingOpenComanda = Boolean(selectedOrder?.status === "open" && closeOpenOrder)
  const readyToPickOrder = isAnonymous || Boolean(ownerId)

  return (
    <dialog
      ref={ref}
      aria-labelledby={idPrefix + "-title"}
      onClose={close}
      className="m-auto max-h-none w-[min(96vw,1000px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <form onSubmit={handleSubmit} className="flex max-h-[92dvh] flex-col text-sm">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3 sm:px-5">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <Wallet size={18}/>
          </div>
          <div className="min-w-0 flex-1">
            <h1 id={idPrefix + "-title"} className="text-base font-semibold tracking-tight sm:text-lg">
              Registrar cobro
            </h1>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50/50 px-4 py-3.5 sm:px-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_310px] lg:items-start">
            {/* COLUMNA IZQUIERDA: CLIENTE + OPERACIÓN + MEDIOS DE PAGO */}
            <div className="min-w-0 space-y-3">
              {/* Cliente / Consumidor final */}
              <section className="space-y-3 rounded-xl border bg-white p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">¿A quién le cobrás?</span>
                  <div className="flex flex-wrap rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      aria-pressed={!isAnonymous}
                      onClick={() => switchMode("client")}
                      className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium text-slate-700 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                      <User size={13}/>Cliente registrado
                    </button>
                    <button
                      type="button"
                      aria-pressed={isAnonymous}
                      onClick={() => switchMode("anonymous")}
                      className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium text-slate-700 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                      <UserRoundX size={13}/>Consumidor final
                    </button>
                  </div>
                </div>

                {!isAnonymous ? (
                  <SearchPicker
                    id={idPrefix + "-client"}
                    label="Cliente"
                    requireQuery={!clientOptions.length}
                    placeholder="Buscar cliente por nombre, teléfono o DNI…"
                    options={clientOptions}
                    onSearch={clients.length ? null : searchClients}
                    onSelectOption={opt => setPickedClient(opt?.raw || (opt ? { id: opt.id, full_name: opt.title } : null))}
                    value={ownerId}
                    onChange={handleClientChange}
                  />
                ) : (
                  <p className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                    Cobro de mostrador como <strong>Consumidor final</strong> sin ficha de cliente.
                  </p>
                )}

                {readyToPickOrder ? (
                  <fieldset className="space-y-2 border-t pt-3">
                    <legend className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Aplicar cobro a
                    </legend>
                    <div className="grid gap-2">
                      {pendingOrdersForTarget.map(o => {
                        const active = orderId === o.id
                        const [kLabel] = orderKindLabels[o.kind] || [o.kind]
                        return (
                          <label
                            key={o.id}
                            className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                              active
                                ? "border-teal-500 bg-teal-50/60 ring-1 ring-teal-500/20"
                                : "border-slate-200 bg-white hover:bg-slate-50"
                            }`}>
                            <div className="flex min-w-0 flex-1 items-start gap-2.5">
                              <input
                                type="radio"
                                name="target_order"
                                checked={active}
                                onChange={() => handleOrderPick(o.id)}
                                className="mt-1 size-4 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  <span className={`rounded-full px-2 py-0.5 font-semibold ${
                                    o.status === "closed"
                                      ? "bg-teal-100 text-teal-900"
                                      : "bg-amber-100 text-amber-900"
                                  }`}>
                                    {o.status === "closed" ? "Venta" : "Comanda abierta"}
                                  </span>
                                  <span className="font-semibold text-slate-900">{kLabel}</span>
                                  {o.pet_name && <span className="text-slate-600">· {o.pet_name}</span>}
                                  <span className="text-slate-500">· {formatDateTime(o.closed_at || o.created_at)}</span>
                                </div>
                                <p className="mt-1 truncate text-xs text-slate-600">
                                  {o.lines.length
                                    ? o.lines.map(l => `${Number(l.quantity)}× ${l.description}`).join(" · ")
                                    : "Sin ítems cargados"}
                                </p>
                              </div>
                            </div>
                            <div className="text-right">
                              <p className="text-[11px] text-slate-500">Saldo pendiente</p>
                              <strong className="text-sm tabular-nums text-slate-950">{ars(o.balance)}</strong>
                            </div>
                          </label>
                        )
                      })}

                      <label
                        className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-xs transition-colors ${
                          !orderId
                            ? "border-teal-500 bg-teal-50/60 ring-1 ring-teal-500/20"
                            : "border-slate-200 bg-white hover:bg-slate-50"
                        }`}>
                        <input
                          type="radio"
                          name="target_order"
                          checked={!orderId}
                          onChange={() => handleOrderPick("")}
                          className="size-4 shrink-0"
                        />
                        <div>
                          <p className="font-semibold text-slate-900">
                            {isAnonymous
                              ? "Cobro directo sin venta asociada"
                              : "Dejar como saldo a favor del cliente"}
                          </p>
                          <p className="text-[11px] text-slate-600">
                            {isAnonymous
                              ? "Ingresa directo a la caja diaria como Consumidor final."
                              : "Adelanto sin asociar todavía a una venta; después podés aplicarlo desde cualquier comanda o venta."}
                          </p>
                        </div>
                      </label>
                    </div>
                  </fieldset>
                ) : (
                  <p className="text-xs text-slate-500">
                    Buscá un cliente arriba para ver si tiene comandas o ventas con saldo pendiente, o cambiá a <strong>Consumidor final</strong> para un cobro rápido de mostrador.
                  </p>
                )}
              </section>

              {/* Medios de pago múltiples */}
              <section className="space-y-2.5 rounded-xl border bg-white p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Wallet size={16} className="text-teal-700"/>Medios de pago
                  </h2>
                  <span className="text-xs text-slate-500">
                    Podés combinar varios medios
                  </span>
                </div>

                <PaymentSplitsEditor
                  rows={paymentRows}
                  setRows={setPaymentRows}
                  balance={targetBalance}
                  freeAmount={freeAmount}
                  idPrefix={idPrefix + "-split"}
                  disabled={busy || !readyToPickOrder}
                />
              </section>
            </div>

            {/* COLUMNA DERECHA: RESUMEN */}
            <aside className="space-y-3.5 rounded-xl border bg-white p-4 lg:sticky lg:top-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Resumen del cobro</h2>
                {selectedOrder && onOpenOrder && (
                  <button
                    type="button"
                    onClick={() => {
                      ref.current.close()
                      onOpenOrder(selectedOrder.id)
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:underline">
                    Abrir completo <ArrowUpRight size={13}/>
                  </button>
                )}
              </div>

              {!readyToPickOrder ? (
                <p className="text-xs text-slate-500">
                  Seleccioná un cliente o elegí <strong>Consumidor final</strong> para ver el resumen del cobro.
                </p>
              ) : selectedOrder ? (
                <div className="space-y-3">
                  <div className="rounded-xl border bg-slate-50 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <Receipt size={13} className="text-teal-700"/>
                      {selectedOrder.status === "closed" ? "Venta" : "Comanda"} · {orderKindLabels[selectedOrder.kind]?.[0] || selectedOrder.kind}
                      {selectedOrder.pet_name ? ` · ${selectedOrder.pet_name}` : ""}
                    </p>
                    {!!selectedOrder.lines.length && (
                      <ul className="mt-2 space-y-1 border-t pt-2 text-[11px] text-slate-700">
                        {selectedOrder.lines.slice(0, 5).map(l => (
                          <li key={l.id} className="flex justify-between gap-2">
                            <span className="truncate">{Number(l.quantity)}× {l.description}</span>
                            <span className={`shrink-0 tabular-nums font-medium ${Number(l.unit_price) < 0 ? "text-emerald-800" : ""}`}>
                              {ars(l.subtotal)}
                            </span>
                          </li>
                        ))}
                        {selectedOrder.lines.length > 5 && (
                          <li className="text-slate-500">+{selectedOrder.lines.length - 5} ítem(s) más…</li>
                        )}
                      </ul>
                    )}
                  </div>

                  <dl className="space-y-1.5 text-sm">
                    <div className="flex justify-between text-xs text-slate-600">
                      <dt>Total operación</dt>
                      <dd className="tabular-nums font-medium text-slate-900">{ars(selectedOrder.total)}</dd>
                    </div>
                    <div className="flex justify-between text-xs text-slate-600">
                      <dt>Ya aplicado</dt>
                      <dd className="tabular-nums font-medium text-slate-900">{ars(selectedOrder.allocated_total)}</dd>
                    </div>
                    <div className="flex justify-between text-xs text-slate-600">
                      <dt>Saldo pendiente</dt>
                      <dd className="tabular-nums font-semibold text-slate-900">{ars(selectedOrder.balance)}</dd>
                    </div>
                    <div className="flex items-baseline justify-between border-t pt-2.5">
                      <dt className="font-semibold text-slate-900">A cobrar ahora</dt>
                      <dd className="text-2xl font-bold tabular-nums text-slate-950">{ars(plannedTotal)}</dd>
                    </div>
                    {!overpaid && plannedTotal > 0 && (
                      <div className={`flex justify-between rounded-xl px-3 py-2 text-xs font-semibold ${
                        remaining === 0 ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-950"
                      }`}>
                        <dt>{remaining === 0 ? "Resultado" : "Saldo restante"}</dt>
                        <dd className="tabular-nums">{remaining === 0 ? "Quedará saldada" : ars(remaining)}</dd>
                      </div>
                    )}
                  </dl>

                  {selectedOrder.status === "open" && onCheckoutOrder && (
                    <div className="space-y-2 border-t pt-3 text-xs text-slate-700">
                      <label className="flex cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          checked={closeOpenOrder}
                          onChange={e => setCloseOpenOrder(e.target.checked)}
                          className="mt-0.5 size-4 shrink-0 rounded"
                        />
                        <span>Cerrar comanda y pasar a <strong>Venta</strong> al cobrar</span>
                      </label>
                      {closeOpenOrder && (
                        <label className="flex cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            checked={issueInternalDoc}
                            onChange={e => setIssueInternalDoc(e.target.checked)}
                            className="mt-0.5 size-4 shrink-0 rounded"
                          />
                          <span>Emitir <strong>Comprobante interno X</strong> automáticamente</span>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border bg-slate-50 p-3 text-xs text-slate-700">
                    <p className="font-semibold text-slate-900">
                      {isAnonymous ? "Consumidor final" : selectedClient?.full_name}
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      {isAnonymous
                        ? "Se registrará como cobro directo de mostrador en caja diaria."
                        : "Se registrará como saldo a favor disponible para imputar más adelante."}
                    </p>
                  </div>
                  <div className="flex items-baseline justify-between border-t pt-2.5">
                    <span className="font-semibold text-slate-900">Total a registrar</span>
                    <strong className="text-2xl font-bold tabular-nums text-slate-950">{ars(plannedTotal)}</strong>
                  </div>
                </div>
              )}

              {!!plannedPayments.length && (
                <div className="space-y-1 border-t pt-3 text-xs">
                  <p className="font-semibold uppercase tracking-wide text-slate-500">Detalle de medios</p>
                  {plannedPayments.map((p, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-slate-700">
                      <span className="truncate">{p.method}{p.reference ? ` (${p.reference})` : ""}</span>
                      <strong className="shrink-0 tabular-nums text-slate-900">{ars(roundMoney(p.amount))}</strong>
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                  {error}
                </p>
              )}

              <div className="space-y-2 pt-0.5">
                <button
                  type="submit"
                  disabled={busy || !readyToPickOrder || !plannedPayments.length || overpaid}
                  className="primary w-full justify-center py-2.5 text-sm font-semibold disabled:opacity-50">
                  <Check size={16}/>
                  {busy
                    ? "Registrando…"
                    : isClosingOpenComanda
                      ? `Facturar y cobrar ${ars(plannedTotal)}`
                      : `Registrar cobro (${ars(plannedTotal)})`}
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
