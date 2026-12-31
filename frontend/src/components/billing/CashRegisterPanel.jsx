import React, { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import {
  AlertTriangle, ArrowDownCircle, ArrowLeftRight, ArrowUpCircle,
  Lock, Printer, Receipt, Unlock,
} from "lucide-react"
import { shortDate } from "../../data/patients"
import { ars, formatDateTime, orderKindLabels } from "../../data/billing"
import { diffMeta, printCashCloseReport } from "./CashSessionModals"

function linkedOrdersForPayment(pay, ordersById) {
  const seen = new Set()
  const linked = []
  for (const alloc of pay.allocations || []) {
    if (alloc.reversed_at) continue
    if (seen.has(alloc.order_id)) continue
    seen.add(alloc.order_id)
    const ord = ordersById.get(alloc.order_id)
    if (ord) linked.push(ord)
  }
  return linked
}

function buildSessionLedger(session, payments, ordersById) {
  if (!session) return []
  const belongs = row => row.cash_session_id
    ? row.cash_session_id === session.id
    : session.name.toLowerCase() === "principal" && session.register_kind !== "periodic"
  const openedMs = Date.parse(session.opened_at)
  const closedMs = session.closed_at ? Date.parse(session.closed_at) : Infinity
  const rows = []

  for (const pay of payments) {
    const linkedOrders = linkedOrdersForPayment(pay, ordersById)
    const paidMs = Date.parse(pay.paid_at)
    if (belongs(pay) && paidMs >= openedMs && paidMs <= closedMs) {
      rows.push({
        id: "pay-" + pay.id,
        paymentId: pay.id,
        paymentKind: pay.kind,
        direction: "in",
        kind: pay.kind === "deposit" ? "Seña" : "Cobro",
        occurredAt: pay.paid_at,
        ts: paidMs,
        method: pay.method,
        isCash: (pay.method || "").trim().toLowerCase() === "efectivo",
        title: pay.owner_name,
        ownerId: pay.owner_id,
        detail: [pay.surgery_label, pay.reference ? "Ref: " + pay.reference : ""].filter(Boolean).join(" · "),
        actor: pay.received_by_name,
        amount: Number(pay.amount),
        linkedOrders,
        availableAmount: Number(pay.available_amount || 0),
      })
    }
    for (const ref of pay.refunds || []) {
      const refMs = Date.parse(ref.refunded_at)
      if (belongs(ref) && refMs >= openedMs && refMs <= closedMs) {
        rows.push({
          id: "ref-" + ref.id,
          paymentId: pay.id,
          paymentKind: pay.kind,
          direction: "out",
          kind: "Devolución",
          occurredAt: ref.refunded_at,
          ts: refMs,
          method: pay.method,
          isCash: (pay.method || "").trim().toLowerCase() === "efectivo",
          title: pay.owner_name,
          ownerId: pay.owner_id,
          detail: ref.reason,
          actor: ref.authorized_by_name,
          amount: Number(ref.amount),
          linkedOrders,
          availableAmount: 0,
        })
      }
    }
  }

  for (const mov of session.movements || []) {
    const movMs = Date.parse(mov.occurred_at)
    const movMethod = (mov.method || "Efectivo").trim() || "Efectivo"
    const detailParts = []
    if (mov.change_left != null) {
      detailParts.push("Fondo restante " + ars(mov.change_left))
    } else if (mov.transfer_id) {
      detailParts.push("Operación " + mov.transfer_id.slice(0, 8))
    } else {
      if (mov.category) detailParts.push(mov.category)
      if (mov.reference) detailParts.push("Ref: " + mov.reference)
      if (!detailParts.length) {
        detailParts.push(mov.kind === "in" ? "Ingreso manual" : "Egreso manual")
      }
    }
    rows.push({
      id: "mov-" + mov.id,
      paymentId: null,
      paymentKind: null,
      direction: mov.kind === "in" ? "in" : "out",
      kind: mov.change_left != null ? "Retiro" : mov.transfer_id ? "Transferencia" : mov.kind === "in" ? "Ingreso" : "Gasto",
      occurredAt: mov.occurred_at,
      ts: movMs,
      method: movMethod,
      isCash: movMethod.toLowerCase() === "efectivo",
      title: mov.description,
      ownerId: null,
      detail: detailParts.join(" · "),
      actor: mov.recorded_by_name,
      amount: Number(mov.amount),
      linkedOrders: [],
      availableAmount: 0,
    })
  }

  return rows.sort((a, b) => b.ts - a.ts)
}

export default function CashRegisterPanel({
  mode = "daily",
  cashRegisters = [],
  openSession,
  cashSessions = [],
  payments = [],
  orders = [],
  onOpenCash,
  onOpenRegister,
  onAddMovement,
  onCloseCash,
  onViewSession,
  onViewPayment,
  onViewOrder,
}) {
  const [ledgerFilter, setLedgerFilter] = useState("all")
  const [historyRegisterFilter, setHistoryRegisterFilter] = useState("all")
  const isPeriodicMode = mode === "periodic"

  const ordersById = useMemo(() => new Map(orders.map(o => [o.id, o])), [orders])
  const ledger = useMemo(
    () => buildSessionLedger(openSession, payments, ordersById),
    [openSession, payments, ordersById]
  )
  const totalInflows = ledger
    .filter(r => r.direction === "in")
    .reduce((sum, r) => sum + r.amount, 0)
  const totalOutflows = ledger
    .filter(r => r.direction === "out")
    .reduce((sum, r) => sum + r.amount, 0)

  const filteredLedger = ledger.filter(r => {
    if (ledgerFilter === "in") return r.direction === "in"
    if (ledgerFilter === "out") return r.direction === "out"
    if (ledgerFilter === "cash") return r.isCash
    return true
  })

  const activeRegisters = useMemo(
    () => cashRegisters.filter(r => r.active && (isPeriodicMode ? r.kind === "periodic" : r.kind !== "periodic")),
    [cashRegisters, isPeriodicMode]
  )
  const scopedSessions = useMemo(
    () => cashSessions.filter(s => (isPeriodicMode ? s.register_kind === "periodic" : s.register_kind !== "periodic")),
    [cashSessions, isPeriodicMode]
  )
  const lastClosed = scopedSessions.find(s => s.status === "closed") || null
  const byMethod = openSession?.summary?.by_method || []
  const isPeriodic = openSession ? openSession.register_kind === "periodic" : isPeriodicMode

  // Filtros de historial por caja cuando hay más de una caja en esta vista
  const historyRegisterNames = useMemo(() => {
    const map = new Map()
    for (const s of scopedSessions) {
      const key = s.register_id || s.name
      if (!map.has(key)) map.set(key, s.name)
    }
    return [...map.entries()]
  }, [scopedSessions])

  const filteredHistory = useMemo(() => {
    if (historyRegisterFilter === "all") return scopedSessions
    return scopedSessions.filter(s => (s.register_id || s.name) === historyRegisterFilter)
  }, [scopedSessions, historyRegisterFilter])

  return (
    <div className="space-y-6">
      {/* 1. Jornada diaria o período activo */}
      {!openSession ? (
        <section className={`rounded-xl border p-4 ${
          isPeriodicMode ? "border-sky-200 bg-sky-50/50" : "border-amber-200 bg-amber-50/70"
        }`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl space-y-1">
              <div className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isPeriodicMode ? "bg-sky-100 text-sky-900" : "bg-amber-100 text-amber-900"
              }`}>
                <Lock size={13}/>
                {isPeriodicMode ? "Sin caja periódica abierta" : "Sin caja diaria abierta hoy"}
              </div>
              <h2 className="text-base font-semibold text-slate-900">
                {isPeriodicMode
                  ? activeRegisters.length > 0
                    ? "Abrí una caja periódica para acumular saldo o registrar gastos"
                    : "Creá una caja del mes, pozo o caja fuerte"
                  : "Abrí la caja diaria para registrar cobros y movimientos de hoy"}
              </h2>
              <p className="text-xs text-slate-700">
                {isPeriodicMode
                  ? "Queda abierta varios días o todo el mes sin pedir cierre diario. Recibe transferencias desde las cajas diarias, pagos a proveedores y retiros."
                  : "Elegí una caja diaria para iniciar la jornada de hoy con su fondo inicial de efectivo."}
              </p>
              {lastClosed && (
                <p className="pt-1 text-xs text-slate-600">
                  Último cierre ({lastClosed.name} · {shortDate(lastClosed.business_date)}): efectivo declarado{" "}
                  <strong>{ars(lastClosed.counted_cash)}</strong> · cerrado por {lastClosed.closed_by_name}.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {activeRegisters.length > 0 ? (
                activeRegisters.map((reg, index) => (
                  <button
                    key={reg.id}
                    type="button"
                    className={index === 0 ? "primary shrink-0" : "secondary shrink-0"}
                    onClick={() => onOpenRegister ? onOpenRegister(reg.id) : onOpenCash()}>
                    <Unlock size={15}/>Abrir {reg.name}
                  </button>
                ))
              ) : (
                <button type="button" className="primary shrink-0" onClick={onOpenCash}>
                  <Unlock size={16}/>{isPeriodicMode ? "Crear y abrir caja periódica" : "Abrir caja diaria"}
                </button>
              )}
            </div>
          </div>
        </section>
      ) : openSession.is_previous_day ? (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-200/80 px-2.5 py-0.5 text-xs font-semibold text-amber-950">
                <AlertTriangle size={13}/>Cierre pendiente · {openSession.name} ({shortDate(openSession.business_date)})
              </div>
              <h2 className="text-base font-semibold text-slate-900">
                Quedó abierta la jornada del {shortDate(openSession.business_date)} en {openSession.name}
              </h2>
              <p className="text-xs text-slate-700">
                Hacé el arqueo y cierre de esa jornada para volver a abrir {openSession.name} hoy.
              </p>
            </div>
            <button type="button" className="primary shrink-0" onClick={onCloseCash}>
              <Lock size={16}/>Cerrar {openSession.name}
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="space-y-4 border-t pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    isPeriodic ? "bg-sky-100 text-sky-900" : "bg-emerald-100 text-emerald-900"
                  }`}>
                    <Unlock size={13}/>
                    {isPeriodic
                      ? `Caja periódica · ${openSession.name} · Desde ${shortDate(openSession.business_date)}`
                      : `Jornada · ${openSession.name} · ${shortDate(openSession.business_date)}`}
                  </span>
                  <span className="text-xs text-slate-600">
                    Abierta {formatDateTime(openSession.opened_at)} por {openSession.opened_by_name}
                    {isPeriodic ? " · Transferencias, gastos y retiros (sin cobros directos)" : ""}
                  </span>
                </div>
                {openSession.opening_notes && (
                  <p className="text-xs text-slate-600">{openSession.opening_notes}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="secondary" onClick={onAddMovement}>
                  <ArrowLeftRight size={15}/>Ingreso o gasto
                </button>
                <button type="button" className="primary" onClick={onCloseCash}>
                  <Lock size={15}/>{isPeriodic ? "Cerrar período" : "Cerrar jornada"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border bg-slate-50/70 p-3.5">
                <p className="text-xs font-medium text-slate-500">Fondo inicial</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                  {ars(openSession.opening_amount)}
                </p>
                <p className="text-[11px] text-slate-500">Efectivo al abrir</p>
              </div>
              <div className="rounded-xl border bg-slate-50/70 p-3.5">
                <p className="text-xs font-medium text-slate-500">
                  {isPeriodic ? "Ingresos del período" : "Ingresos de la jornada"}
                </p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">
                  + {ars(totalInflows)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {isPeriodic ? "Transferencias recibidas y refuerzos" : "Cobros, señas y refuerzos"}
                </p>
              </div>
              <div className="rounded-xl border bg-slate-50/70 p-3.5">
                <p className="text-xs font-medium text-slate-500">
                  {isPeriodic ? "Egresos del período" : "Egresos de la jornada"}
                </p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-red-700">
                  − {ars(totalOutflows)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {isPeriodic ? "Transferencias enviadas, gastos y retiros" : "Retiros, gastos y devoluciones"}
                </p>
              </div>
              <div className={`rounded-xl border p-3.5 ${
                isPeriodic ? "border-sky-200 bg-sky-50/50" : "border-teal-200 bg-teal-50/50"
              }`}>
                <p className={`text-xs font-medium ${isPeriodic ? "text-sky-900" : "text-teal-900"}`}>
                  Efectivo calculado
                </p>
                <p className={`mt-1 text-xl font-semibold tabular-nums ${isPeriodic ? "text-sky-950" : "text-teal-950"}`}>
                  {ars(openSession.expected_cash)}
                </p>
                <p className={`text-[11px] ${isPeriodic ? "text-sky-800" : "text-teal-800"}`}>
                  {isPeriodic && Number(openSession.expected_non_cash || 0) === 0
                    ? "Saldo disponible en caja"
                    : <>Otros medios: <strong>{ars(openSession.expected_non_cash)}</strong></>}
                </p>
              </div>
            </div>

            {/* Desglose compacto por medio de pago */}
            {(!isPeriodic || byMethod.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700">Por medio:</span>
                {byMethod.length ? (
                  byMethod.map(m => (
                    <span
                      key={m.method}
                      className="inline-flex items-center gap-1.5 rounded-lg border bg-slate-50 px-2.5 py-1 text-slate-800">
                      <span className="font-medium">{m.method}</span>
                      <span className="text-slate-500">({m.count})</span>
                      <strong className="tabular-nums text-slate-950">{ars(m.net)}</strong>
                    </span>
                  ))
                ) : (
                  <span className="text-slate-500">Sin cobros registrados todavía.</span>
                )}
                <span className="ml-auto flex flex-wrap items-center gap-3 text-slate-600">
                  <span>Cobrado neto: <strong className="tabular-nums text-slate-900">{ars(openSession.summary?.net_collected)}</strong></span>
                  <span>Total jornada: <strong className="tabular-nums text-teal-900">{ars(openSession.expected_total)}</strong></span>
                </span>
              </div>
            )}
          </section>

          {/* Ingresos y egresos — ANCHO COMPLETO */}
          <section className="space-y-3 border-t pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {isPeriodic ? "Movimientos del período" : "Ingresos y egresos"} · {openSession.name} ({ledger.length})
                </h2>
                <p className="text-xs text-slate-600">
                  {isPeriodic
                    ? "Detalle cronológico de transferencias entre cajas, gastos, ingresos y retiros de este período."
                    : "Detalle cronológico de cobros, señas, devoluciones y movimientos de esta jornada. Tocá un cobro o su venta para ver el detalle."}
                </p>
              </div>
              <div className="flex flex-wrap rounded-md bg-slate-100 p-1">
                {[
                  ["all", "Todos"],
                  ["in", "Ingresos"],
                  ["out", "Egresos"],
                  ["cash", "Solo efectivo"],
                ].map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={ledgerFilter === key}
                    onClick={() => setLedgerFilter(key)}
                    className="rounded px-2.5 py-1 text-xs font-medium aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div tabIndex={0} role="region" aria-label="Ingresos y egresos del día"
              className="overflow-x-auto rounded-xl border bg-white">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                  <tr className="border-b">
                    <th scope="col" className="px-4 py-3">Hora</th>
                    <th scope="col" className="px-4 py-3">Tipo</th>
                    <th scope="col" className="px-4 py-3">Concepto / Cliente</th>
                    <th scope="col" className="px-4 py-3">Venta / Origen</th>
                    <th scope="col" className="px-4 py-3">Medio</th>
                    <th scope="col" className="px-4 py-3 text-right">Importe</th>
                    <th scope="col" className="px-4 py-3 text-right">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredLedger.map(row => {
                    const primaryOrder = row.linkedOrders.length === 1 ? row.linkedOrders[0] : null
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <th scope="row" className="whitespace-nowrap px-4 py-3 font-normal text-slate-600">
                          {formatDateTime(row.occurredAt)}
                        </th>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                            row.direction === "in"
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-red-50 text-red-800"
                          }`}>
                            {row.direction === "in" ? <ArrowDownCircle size={12}/> : <ArrowUpCircle size={12}/>}
                            {row.kind}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {row.ownerId ? (
                            <Link to={"/clientes/" + row.ownerId} className="font-semibold text-teal-800 hover:underline">
                              {row.title}
                            </Link>
                          ) : (
                            <span className="font-semibold text-slate-900">{row.title}</span>
                          )}
                          <p className="text-[11px] text-slate-500">
                            {[row.detail, row.actor].filter(Boolean).join(" · ")}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {primaryOrder ? (
                            <button
                              type="button"
                              onClick={() => onViewOrder && onViewOrder(primaryOrder.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/60 px-2 py-1 text-left font-medium text-teal-900 hover:bg-teal-100/70">
                              <Receipt size={12} className="shrink-0"/>
                              <span className="max-w-52 truncate">
                                {primaryOrder.status === "closed" ? "Venta" : "Comanda"} · {orderKindLabels[primaryOrder.kind]?.[0] || primaryOrder.kind}
                                {primaryOrder.pet_name ? ` · ${primaryOrder.pet_name}` : ""}
                                {primaryOrder.active_internal_document ? ` (${primaryOrder.active_internal_document.number})` : ""}
                              </span>
                            </button>
                          ) : row.linkedOrders.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => onViewPayment && onViewPayment(row.paymentId)}
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/60 px-2 py-1 font-medium text-teal-900 hover:bg-teal-100/70">
                              <Receipt size={12}/>{row.linkedOrders.length} ventas asociadas
                            </button>
                          ) : row.paymentId ? (
                            <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              {row.paymentKind === "deposit" ? "Seña sin aplicar" : "Saldo a favor (sin venta)"}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500">Movimiento de caja</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700">{row.method}</td>
                        <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${
                          row.direction === "in" ? "text-emerald-700" : "text-red-700"
                        }`}>
                          {row.direction === "in" ? "+" : "−"}{ars(row.amount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {row.paymentId && onViewPayment ? (
                            <button
                              type="button"
                              onClick={() => onViewPayment(row.paymentId)}
                              className="secondary py-1 text-xs">
                              Ver cobro
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                  {!filteredLedger.length && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        No hay movimientos en esta vista todavía.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Historial de cierres */}
      <section className="space-y-3 border-t pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isPeriodicMode ? "Historial de períodos y cierres" : "Historial de cierres diarios"}
            </h2>
            <p className="text-xs text-slate-600">
              {isPeriodicMode
                ? "Períodos cerrados de cajas mensuales o de tesorería con arqueo e impresión de resumen."
                : "Jornadas diarias por caja con arqueo de efectivo, diferencias e impresión de resumen."}
            </p>
          </div>
          {historyRegisterNames.length > 1 && (
            <div className="flex flex-wrap rounded-md bg-slate-100 p-1">
              <button type="button" aria-pressed={historyRegisterFilter === "all"}
                onClick={() => setHistoryRegisterFilter("all")}
                className="rounded px-2.5 py-1 text-xs font-medium aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                Todas
              </button>
              {historyRegisterNames.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={historyRegisterFilter === key}
                  onClick={() => setHistoryRegisterFilter(key)}
                  className="rounded px-2.5 py-1 text-xs font-medium aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div tabIndex={0} role="region" aria-label="Historial de cierres diarios"
          className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr className="border-b">
                <th scope="col" className="px-4 py-3">Caja / Jornada</th>
                <th scope="col" className="px-4 py-3">Apertura / Cierre</th>
                <th scope="col" className="px-4 py-3 text-right">Fondo</th>
                <th scope="col" className="px-4 py-3 text-right">Calculado</th>
                <th scope="col" className="px-4 py-3 text-right">Declarado</th>
                <th scope="col" className="px-4 py-3 text-right">Otros medios</th>
                <th scope="col" className="px-4 py-3">Diferencia</th>
                <th scope="col" className="px-4 py-3 text-right">Resumen</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredHistory.map(s => {
                const [badgeLabel, badgeCls] = s.status === "open"
                  ? s.is_previous_day
                    ? ["Cierre pendiente", "bg-amber-100 text-amber-900"]
                    : ["Abierta", "bg-emerald-100 text-emerald-800"]
                  : diffMeta(s.difference)
                return (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <th scope="row" className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                      <span className="inline-flex items-center gap-1.5">
                        {s.name} · {s.register_kind === "periodic" ? "Desde " : ""}{shortDate(s.business_date)}
                        {s.register_kind === "periodic" && (
                          <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-sky-800">
                            Periódica
                          </span>
                        )}
                      </span>
                      <p className="text-xs font-normal text-slate-500">{s.branch_name}</p>
                    </th>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p>Abrió: {formatDateTime(s.opened_at)} ({s.opened_by_name})</p>
                      {s.closed_at && <p>Cerró: {formatDateTime(s.closed_at)} ({s.closed_by_name})</p>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{ars(s.opening_amount)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums">{ars(s.expected_cash)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                      {s.counted_cash != null ? ars(s.counted_cash) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{ars(s.expected_non_cash)}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className={"inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold " + badgeCls}>
                        {badgeLabel}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" className="secondary py-1 text-xs"
                          onClick={() => onViewSession(s.id)}>
                          Ver
                        </button>
                        <button type="button" aria-label={"Imprimir cierre " + s.business_date}
                          className="secondary p-1.5 text-xs" onClick={() => printCashCloseReport(s)}>
                          <Printer size={14}/>
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!filteredHistory.length && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-600">
                    {isPeriodicMode
                      ? "Todavía no hay períodos registrados en cajas periódicas."
                      : "Todavía no hay jornadas diarias registradas."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
