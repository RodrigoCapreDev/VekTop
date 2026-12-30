import React, { useEffect, useId, useRef, useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowUpRight, CheckCircle2, Receipt, RotateCcw, Wallet, X,
} from "lucide-react"
import {
  ars, formatDateTime, orderKindLabels,
} from "../../data/billing"

export default function PaymentDetailModal({
  payment,
  orders = [],
  isAdmin = false,
  onOpenOrder,
  onAllocatePayment,
  onRefund,
  close,
}) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  const ordersById = new Map(orders.map(o => [o.id, o]))
  const available = Number(payment.available_amount || 0)
  const refunded = Number(payment.refunded_amount || 0)
  const allocations = payment.allocations || []
  const activeAllocations = allocations.filter(a => !a.reversed_at)

  // Órdenes pendientes del mismo cliente (o sin cliente si el cobro es de Consumidor final)
  const pendingClientOrders = available > 0 && payment.kind === "payment"
    ? orders.filter(o =>
        (payment.owner_id ? o.owner_id === payment.owner_id : !o.owner_id) &&
        o.status !== "void" &&
        Number(o.balance) > 0
      )
    : []

  async function handleQuickAllocate(orderId) {
    if (!onAllocatePayment) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await onAllocatePayment(payment.id, orderId)
      setNotice("Saldo aplicado a la operación.")
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={idPrefix + "-title"}
      onClose={close}
      className="m-auto max-h-none w-[min(95vw,660px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <div className="flex max-h-[90dvh] flex-col text-sm">
        <header className="flex shrink-0 items-start gap-3 border-b px-5 py-4">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <Wallet size={21}/>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                payment.kind === "deposit"
                  ? "bg-sky-100 text-sky-900"
                  : "bg-emerald-100 text-emerald-900"
              }`}>
                {payment.kind === "deposit" ? "Seña quirúrgica" : "Cobro"}
              </span>
              <span className="text-xs font-semibold text-slate-700">{payment.method}</span>
              {payment.reference && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                  Ref: {payment.reference}
                </span>
              )}
            </div>
            <h1 id={idPrefix + "-title"} className="mt-1 truncate text-lg font-semibold tracking-tight text-slate-900">
              {payment.owner_id ? (
                <Link
                  to={"/clientes/" + payment.owner_id}
                  onClick={() => ref.current.close()}
                  className="text-teal-900 hover:underline">
                  {payment.owner_name}
                </Link>
              ) : (
                <span>{payment.owner_name || "Consumidor final"}</span>
              )}
              <span className="ml-2 font-bold tabular-nums text-emerald-800">{ars(payment.amount)}</span>
            </h1>
            <p className="text-xs text-slate-600">
              Registrado {formatDateTime(payment.paid_at)} · Cobró {payment.received_by_name}
              {payment.surgery_label && ` · ${payment.surgery_label}`}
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
          {/* Resumen de importes del cobro */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Recibido</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{ars(payment.amount)}</p>
            </div>
            <div className="rounded-xl border bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Aplicado a ventas</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{ars(payment.allocated_amount)}</p>
              {refunded > 0 && (
                <p className="text-[11px] text-red-700">Devuelto: {ars(refunded)}</p>
              )}
            </div>
            <div className={`col-span-2 rounded-xl border p-3.5 sm:col-span-1 ${
              available > 0 ? "border-teal-200 bg-teal-50/60" : "bg-slate-50"
            }`}>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">Disponible</p>
              <p className={`mt-1 text-lg font-semibold tabular-nums ${
                available > 0 ? "text-teal-900" : "text-slate-600"
              }`}>
                {ars(payment.available_amount)}
              </p>
              <p className="text-[11px] text-slate-600">
                {available > 0 ? "Saldo a favor sin imputar" : "Imputado en su totalidad"}
              </p>
            </div>
          </div>

          {/* Ventas / Comandas asociadas */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Receipt size={16} className="text-teal-700"/>
                Ventas y comandas asociadas ({activeAllocations.length})
              </h2>
            </div>

            {!allocations.length ? (
              <div className="rounded-xl border border-dashed bg-slate-50/70 p-4 text-xs text-slate-600">
                <p className="font-medium text-slate-800">Este cobro todavía no está aplicado a ninguna venta.</p>
                <p className="mt-1">
                  Queda registrado como <strong>{payment.kind === "deposit" ? "seña quirúrgica disponible" : "saldo a favor del cliente"}</strong> hasta que se impute a una comanda o venta.
                </p>
              </div>
            ) : (
              <div className="divide-y rounded-xl border bg-white">
                {allocations.map(alloc => {
                  const order = ordersById.get(alloc.order_id)
                  const reversed = Boolean(alloc.reversed_at)
                  const [kLabel] = order ? (orderKindLabels[order.kind] || [order.kind]) : ["Operación"]
                  return (
                    <div
                      key={alloc.id}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
                        reversed ? "bg-slate-50 text-slate-500" : ""
                      }`}>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            reversed
                              ? "bg-red-50 text-red-700"
                              : order?.status === "closed"
                                ? "bg-teal-50 text-teal-800"
                                : "bg-amber-50 text-amber-900"
                          }`}>
                            {reversed ? "Revertida" : order?.status === "closed" ? "Venta" : "Comanda"}
                          </span>
                          <span className="font-semibold text-slate-900">{kLabel}</span>
                          {order?.pet_name && <span className="text-slate-600">· {order.pet_name}</span>}
                          {order?.active_internal_document && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                              {order.active_internal_document.series}-{order.active_internal_document.number}
                            </span>
                          )}
                        </div>
                        {order?.lines?.length > 0 && (
                          <p className="truncate text-[11px] text-slate-600">
                            {order.lines.map(l => `${Number(l.quantity)}× ${l.description}`).join(" · ")}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500">
                          Imputado {formatDateTime(alloc.applied_at)}
                          {order ? ` · Total operación: ${ars(order.total)}` : ""}
                        </p>
                        {reversed && (
                          <p className="text-[11px] text-red-700">
                            Revertida ({formatDateTime(alloc.reversed_at)}): {alloc.reversal_reason}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <strong className={`text-sm tabular-nums ${reversed ? "line-through" : "text-slate-900"}`}>
                          {ars(alloc.amount)}
                        </strong>
                        {order && onOpenOrder && (
                          <button
                            type="button"
                            onClick={() => {
                              ref.current.close()
                              onOpenOrder(order.id)
                            }}
                            className="secondary py-1 text-xs font-semibold text-teal-800">
                            {order.status === "closed" ? "Ver venta" : "Abrir comanda"}
                            <ArrowUpRight size={13}/>
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Aplicar saldo disponible a una venta pendiente del cliente */}
          {!!pendingClientOrders.length && onAllocatePayment && (
            <section className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/50 p-4 text-xs">
              <p className="font-semibold text-teal-950">
                Aplicar saldo disponible ({ars(available)}) a una operación pendiente de {payment.owner_name}
              </p>
              <div className="space-y-2">
                {pendingClientOrders.map(ord => {
                  const [kLabel] = orderKindLabels[ord.kind] || [ord.kind]
                  const toApply = Math.min(available, Number(ord.balance))
                  return (
                    <div key={ord.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900">
                          {ord.status === "closed" ? "Venta" : "Comanda"} · {kLabel}
                          {ord.pet_name ? ` · ${ord.pet_name}` : ""}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Total {ars(ord.total)} · Saldo pendiente: <strong>{ars(ord.balance)}</strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuickAllocate(ord.id)}
                        className="primary py-1 text-xs disabled:opacity-50">
                        <CheckCircle2 size={13}/>Aplicar {ars(toApply)}
                      </button>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* Devoluciones */}
          {!!(payment.refunds || []).length && (
            <section className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Devoluciones registradas
              </h2>
              <div className="divide-y rounded-xl border text-xs">
                {payment.refunds.map(r => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <div>
                      <p className="font-medium text-slate-900">{r.reason}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatDateTime(r.refunded_at)} · Autorizó {r.authorized_by_name}
                      </p>
                    </div>
                    <strong className="tabular-nums text-red-700">−{ars(r.amount)}</strong>
                  </div>
                ))}
              </div>
            </section>
          )}

          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          {notice && <p role="status" className="text-xs font-medium text-teal-800">{notice}</p>}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t bg-slate-50/60 px-5 py-3">
          {isAdmin && available > 0 && onRefund ? (
            <button
              type="button"
              onClick={() => {
                ref.current.close()
                onRefund(payment)
              }}
              className="secondary text-xs text-red-700">
              <RotateCcw size={14}/>Registrar devolución
            </button>
          ) : <span/>}
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cerrar</button>
        </footer>
      </div>
    </dialog>
  )
}
