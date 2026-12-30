import React, { useState } from "react"
import { Link } from "react-router-dom"
import {
  AlertTriangle, ArrowDownCircle, ArrowLeftRight, ArrowUpCircle,
  Lock, Printer, Unlock,
} from "lucide-react"
import { shortDate } from "../../data/patients"
import { ars, formatDateTime } from "../../data/billing"
import { diffMeta, printCashCloseReport } from "./CashSessionModals"

function buildSessionLedger(session, payments) {
  if (!session) return []
  const openedMs = Date.parse(session.opened_at)
  const closedMs = session.closed_at ? Date.parse(session.closed_at) : Infinity
  const rows = []

  for (const pay of payments) {
    const paidMs = Date.parse(pay.paid_at)
    if (paidMs >= openedMs && paidMs <= closedMs) {
      rows.push({
        id: "pay-" + pay.id,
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
      })
    }
    for (const ref of pay.refunds || []) {
      const refMs = Date.parse(ref.refunded_at)
      if (refMs >= openedMs && refMs <= closedMs) {
        rows.push({
          id: "ref-" + ref.id,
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
        })
      }
    }
  }

  for (const mov of session.movements || []) {
    const movMs = Date.parse(mov.occurred_at)
    rows.push({
      id: "mov-" + mov.id,
      direction: mov.kind === "in" ? "in" : "out",
      kind: mov.kind === "in" ? "Ingreso caja" : "Egreso caja",
      occurredAt: mov.occurred_at,
      ts: movMs,
      method: "Efectivo",
      isCash: true,
      title: mov.description,
      ownerId: null,
      detail: mov.kind === "in" ? "Movimiento manual de ingreso" : "Movimiento manual de egreso",
      actor: mov.recorded_by_name,
      amount: Number(mov.amount),
    })
  }

  return rows.sort((a, b) => b.ts - a.ts)
}

export default function CashRegisterPanel({
  openSession,
  cashSessions = [],
  payments = [],
  onOpenCash,
  onAddMovement,
  onCloseCash,
  onViewSession,
}) {
  const [ledgerFilter, setLedgerFilter] = useState("all")

  const ledger = buildSessionLedger(openSession, payments)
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

  const lastClosed = cashSessions.find(s => s.status === "closed") || null

  return (
    <div className="space-y-6">
      {/* Estado actual de la caja */}
      {!openSession ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                <Lock size={13}/>Caja cerrada
              </div>
              <h2 className="text-lg font-semibold text-slate-900">
                Abrí la caja del día para comenzar a operar
              </h2>
              <p className="text-sm text-slate-700">
                Cada día se abre una nueva jornada con el fondo inicial de efectivo. Todos los cobros, señas, ingresos y egresos quedan registrados hasta el arqueo y cierre diario.
              </p>
              {lastClosed && (
                <p className="pt-1 text-xs text-slate-600">
                  Último cierre ({shortDate(lastClosed.business_date)}): efectivo contado{" "}
                  <strong>{ars(lastClosed.counted_cash)}</strong> · cerrado por {lastClosed.closed_by_name}.
                </p>
              )}
            </div>
            <button type="button" className="primary shrink-0" onClick={onOpenCash}>
              <Unlock size={16}/>Abrir caja del día
            </button>
          </div>
        </section>
      ) : openSession.is_previous_day ? (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-200/80 px-2.5 py-0.5 text-xs font-semibold text-amber-950">
                <AlertTriangle size={13}/>Cierre pendiente del {shortDate(openSession.business_date)}
              </div>
              <h2 className="text-lg font-semibold text-slate-900">
                Quedó abierta la caja del {shortDate(openSession.business_date)}
              </h2>
              <p className="text-sm text-slate-700">
                Para abrir la caja de hoy primero hacé el arqueo y cierre de la jornada anterior.
              </p>
            </div>
            <button type="button" className="primary shrink-0" onClick={onCloseCash}>
              <Lock size={16}/>Cerrar caja del {shortDate(openSession.business_date)}
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="rounded-2xl border bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                    <Unlock size={13}/>Caja abierta · {shortDate(openSession.business_date)}
                  </span>
                  <span className="text-xs text-slate-600">
                    Abierta {formatDateTime(openSession.opened_at)} por {openSession.opened_by_name}
                  </span>
                </div>
                {openSession.opening_notes && (
                  <p className="text-xs text-slate-600">{openSession.opening_notes}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="secondary" onClick={onAddMovement}>
                  <ArrowLeftRight size={15}/>Registrar ingreso / egreso
                </button>
                <button type="button" className="primary" onClick={onCloseCash}>
                  <Lock size={15}/>Cerrar caja del día
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-slate-500">Fondo inicial</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
                  {ars(openSession.opening_amount)}
                </p>
                <p className="text-[11px] text-slate-500">Efectivo al abrir</p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-slate-500">Ingresos del día</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">
                  + {ars(totalInflows)}
                </p>
                <p className="text-[11px] text-slate-500">Cobros, señas y refuerzos</p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-slate-500">Egresos del día</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-red-700">
                  − {ars(totalOutflows)}
                </p>
                <p className="text-[11px] text-slate-500">Retiros, gastos y devoluciones</p>
              </div>
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5">
                <p className="text-xs font-medium text-teal-900">Efectivo esperado en cajón</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-teal-950">
                  {ars(openSession.expected_cash)}
                </p>
                <p className="text-[11px] text-teal-800">
                  Otros medios: <strong>{ars(openSession.expected_non_cash)}</strong>
                </p>
              </div>
            </div>
          </section>

          {/* Ingresos y egresos del día + Desglose por medio */}
          <div className="grid gap-5 xl:grid-cols-[2fr_1fr]">
            <section className="space-y-3 rounded-xl border bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">
                    Ingresos y egresos del día ({ledger.length})
                  </h2>
                  <p className="text-xs text-slate-600">
                    Detalle cronológico de cobros, señas, devoluciones y movimientos manuales de caja.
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
                className="overflow-x-auto rounded-lg border">
                <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                    <tr className="border-b">
                      <th scope="col" className="px-3 py-2.5">Hora</th>
                      <th scope="col" className="px-3 py-2.5">Tipo</th>
                      <th scope="col" className="px-3 py-2.5">Concepto / Cliente</th>
                      <th scope="col" className="px-3 py-2.5">Medio</th>
                      <th scope="col" className="px-3 py-2.5 text-right">Importe</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredLedger.map(row => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <th scope="row" className="whitespace-nowrap px-3 py-2.5 font-normal text-slate-600">
                          {formatDateTime(row.occurredAt)}
                        </th>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                            row.direction === "in"
                              ? "bg-emerald-50 text-emerald-800"
                              : "bg-red-50 text-red-800"
                          }`}>
                            {row.direction === "in" ? <ArrowDownCircle size={12}/> : <ArrowUpCircle size={12}/>}
                            {row.kind}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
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
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">{row.method}</td>
                        <td className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums ${
                          row.direction === "in" ? "text-emerald-700" : "text-red-700"
                        }`}>
                          {row.direction === "in" ? "+" : "−"}{ars(row.amount)}
                        </td>
                      </tr>
                    ))}
                    {!filteredLedger.length && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          No hay movimientos en esta vista todavía.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="space-y-3 rounded-xl border bg-white p-5">
              <div>
                <h2 className="font-semibold text-slate-900">Totales por medio de pago</h2>
                <p className="text-xs text-slate-600">Resumen neto de la jornada abierta.</p>
              </div>
              <div tabIndex={0} role="region" aria-label="Totales por medio de pago"
                className="overflow-x-auto rounded-lg border">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                    <tr className="border-b">
                      <th scope="col" className="px-3 py-2">Medio</th>
                      <th scope="col" className="px-3 py-2 text-right">Ops.</th>
                      <th scope="col" className="px-3 py-2 text-right">Neto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(openSession.summary?.by_method || []).map(m => (
                      <tr key={m.method}>
                        <th scope="row" className="px-3 py-2 font-medium text-slate-900">{m.method}</th>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">{m.count}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">{ars(m.net)}</td>
                      </tr>
                    ))}
                    {!(openSession.summary?.by_method || []).length && (
                      <tr>
                        <td colSpan={3} className="px-3 py-6 text-center text-slate-500">
                          Sin cobros hoy todavía.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <dl className="space-y-1 rounded-lg border bg-slate-50 p-3 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Cobrado neto (todos los medios)</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">{ars(openSession.summary?.net_collected)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Total jornada (con fondo inicial)</dt>
                  <dd className="font-semibold tabular-nums text-teal-900">{ars(openSession.expected_total)}</dd>
                </div>
              </dl>
            </section>
          </div>
        </>
      )}

      {/* Historial de cierres diarios */}
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Historial de cierres de caja</h2>
          <p className="text-xs text-slate-600">Jornadas diarias con arqueo de efectivo, diferencias e impresión de resumen.</p>
        </div>
        <div tabIndex={0} role="region" aria-label="Historial de cierres diarios"
          className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr className="border-b">
                <th scope="col" className="px-4 py-3">Jornada</th>
                <th scope="col" className="px-4 py-3">Apertura / Cierre</th>
                <th scope="col" className="px-4 py-3 text-right">Fondo</th>
                <th scope="col" className="px-4 py-3 text-right">Ef. esperado</th>
                <th scope="col" className="px-4 py-3 text-right">Ef. contado</th>
                <th scope="col" className="px-4 py-3 text-right">Otros medios</th>
                <th scope="col" className="px-4 py-3">Estado / Dif.</th>
                <th scope="col" className="px-4 py-3 text-right">Resumen</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {cashSessions.map(s => {
                const [badgeLabel, badgeCls] = s.status === "open"
                  ? s.is_previous_day
                    ? ["Cierre pendiente", "bg-amber-100 text-amber-900"]
                    : ["Abierta", "bg-emerald-100 text-emerald-800"]
                  : diffMeta(s.difference)
                return (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <th scope="row" className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                      {shortDate(s.business_date)}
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
              {!cashSessions.length && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-600">
                    Todavía no hay jornadas de caja registradas.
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
