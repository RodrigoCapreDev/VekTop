import React, { useEffect, useId, useRef, useState } from "react"
import { Link, useOutletContext } from "react-router-dom"
import {
  ArrowLeftRight, CalendarCheck2, Check, Lock, Printer, Receipt,
  RotateCcw, Search, ShoppingBag, Unlock, Wallet, X,
} from "lucide-react"
import { localDay } from "../data/mockData"
import { shortDate } from "../data/patients"
import {
  ars, formatDateTime, localDayOf, orderKindLabels, orderStatusStyles,
  paymentMethods, paymentStatusStyles, orderSections, ordersForSection,
} from "../data/billing"
import CounterSaleModal from "../components/billing/CounterSaleModal"
import OrderModal from "../components/billing/OrderModal"
import {
  CashMovementModal, CashSessionDetailModal, CloseCashModal, OpenCashModal,
  diffMeta, printCashCloseReport,
} from "../components/billing/CashSessionModals"

const normalize = value =>
  (value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

function NewPaymentModal({ clients, orders, onSubmit, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const [ownerId, setOwnerId] = useState(clients[0]?.id || "")
  const [orderId, setOrderId] = useState("")
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState("Efectivo")
  const [reference, setReference] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const clientPendingOrders = orders.filter(
    o => o.owner_id === ownerId && o.status !== "void" && Number(o.balance) > 0
  )

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      await onSubmit({
        owner_id: ownerId,
        amount,
        method,
        reference: reference.trim(),
        order_id: orderId || null,
      })
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="panel m-auto w-[min(94vw,500px)] backdrop:bg-slate-900/35">
      <form className="grid gap-4 text-sm" onSubmit={save}>
        <div className="flex items-center justify-between">
          <h1 id={idPrefix + "-title"} className="text-xl font-semibold">Registrar cobro</h1>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>

        <div>
          <label htmlFor={idPrefix + "-client"} className="block font-medium">Cliente</label>
          <select id={idPrefix + "-client"} required autoFocus className="field" value={ownerId}
            onChange={e => { setOwnerId(e.target.value); setOrderId("") }}>
            {clients.map(c => (
              <option key={c.id} value={c.id}>{c.full_name} · {c.phone}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={idPrefix + "-order"} className="block font-medium">Aplicar a comanda o venta (opcional)</label>
          <select id={idPrefix + "-order"} className="field" value={orderId}
            onChange={e => {
              setOrderId(e.target.value)
              const selected = clientPendingOrders.find(o => o.id === e.target.value)
              if (selected) setAmount(String(selected.balance))
            }}>
            <option value="">Dejar como saldo a favor del cliente</option>
            {clientPendingOrders.map(o => (
              <option key={o.id} value={o.id}>
                {o.status === "closed" ? "Venta" : "Comanda"} · {orderKindLabels[o.kind]?.[0] || o.kind}{o.pet_name ? " · " + o.pet_name : ""} · Saldo {ars(o.balance)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={idPrefix + "-amt"} className="block font-medium">Importe (ARS)</label>
            <input id={idPrefix + "-amt"} type="number" step="0.01" min="0.01" required
              className="field tabular-nums" value={amount} onChange={e => setAmount(e.target.value)}/>
          </div>
          <div>
            <label htmlFor={idPrefix + "-method"} className="block font-medium">Medio de pago</label>
            <select id={idPrefix + "-method"} className="field" value={method} onChange={e => setMethod(e.target.value)}>
              {paymentMethods.map(m => <option key={m}>{m}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor={idPrefix + "-ref"} className="block font-medium">Referencia / comprobante</label>
          <input id={idPrefix + "-ref"} className="field" value={reference}
            onChange={e => setReference(e.target.value)} placeholder="Opcional"/>
        </div>

        {error && <p role="alert" className="text-red-700">{error}</p>}

        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={busy || !ownerId} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Guardando…" : "Registrar cobro"}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function RefundModal({ payment, onSubmit, close }) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const [amount, setAmount] = useState(String(payment.available_amount))
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      await onSubmit(payment.id, amount, reason.trim())
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="panel m-auto w-[min(94vw,460px)] backdrop:bg-slate-900/35">
      <form className="grid gap-4 text-sm" onSubmit={save}>
        <div className="flex items-center justify-between">
          <h1 id={idPrefix + "-title"} className="text-xl font-semibold">Registrar devolución</h1>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>
        <div className="rounded-lg border bg-slate-50 p-3 text-xs">
          <p className="font-semibold text-slate-900">{payment.owner_name}</p>
          <p className="text-slate-600">
            {payment.kind === "deposit" ? "Seña" : "Cobro"} · {payment.method} · Disponible para devolver:{" "}
            <strong>{ars(payment.available_amount)}</strong>
          </p>
        </div>
        <div>
          <label htmlFor={idPrefix + "-amt"} className="block font-medium">Monto a devolver (ARS)</label>
          <input id={idPrefix + "-amt"} type="number" step="0.01" min="0.01" max={payment.available_amount}
            required autoFocus className="field tabular-nums" value={amount}
            onChange={e => setAmount(e.target.value)}/>
        </div>
        <div>
          <label htmlFor={idPrefix + "-reason"} className="block font-medium">Motivo (obligatorio)</label>
          <textarea id={idPrefix + "-reason"} rows={2} required pattern=".*\S.*"
            className="field resize-y" value={reason} onChange={e => setReason(e.target.value)}
            placeholder="Ej. Cancelación de cirugía o devolución de producto."/>
        </div>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={busy} className="primary bg-red-700 hover:bg-red-800 disabled:opacity-50">
            <RotateCcw size={15}/>{busy ? "Procesando…" : "Confirmar devolución"}
          </button>
        </div>
      </form>
    </dialog>
  )
}

export default function BillingPage({
  account,
  orders,
  payments,
  clients,
  items,
  cashSessions = [],
  onOpenCash,
  onAddCashMovement,
  onCloseCash,
  onCreateCounterSale,
  onAddLine,
  onDeleteLine,
  onImportEstimate,
  onCloseOrder,
  onVoidOrder,
  onCreatePayment,
  onAllocatePayment,
  onReverseAllocation,
  onRefundPayment,
  onIssueInternalDoc,
  onVoidInternalDoc,
  onRegisterInvoice,
  onVoidInvoice,
}) {
  const { toggle } = useOutletContext()
  const idPrefix = useId()
  const isAdmin = account?.role === "admin"

  const [tab, setTab] = useState("open")
  const [search, setSearch] = useState("")
  const [stateFilter, setStateFilter] = useState("all")
  const [kindFilter, setKindFilter] = useState("all")
  const [payFilter, setPayFilter] = useState("all")

  const [selectedOrderId, setSelectedOrderId] = useState(null)
  const [creatingSale, setCreatingSale] = useState(false)
  const [creatingPayment, setCreatingPayment] = useState(false)
  const [refundTarget, setRefundTarget] = useState(null)
  const [openingCash, setOpeningCash] = useState(false)
  const [addingMovement, setAddingMovement] = useState(false)
  const [closingCash, setClosingCash] = useState(false)
  const [viewingSessionId, setViewingSessionId] = useState(null)

  const openSession = cashSessions.find(s => s.status === "open") || null
  const viewingSession = viewingSessionId ? cashSessions.find(s => s.id === viewingSessionId) : null

  const today = localDay()
  const collectedToday = payments
    .filter(p => localDayOf(p.paid_at) === today)
    .reduce((sum, p) => sum + Number(p.amount) - Number(p.refunded_amount), 0)
  const totalBalance = orders
    .filter(o => o.status !== "void")
    .reduce((sum, o) => sum + Number(o.balance), 0)
  const openOrdersCount = orders.filter(o => o.status === "open").length
  const availableCreditTotal = payments.reduce((sum, p) => sum + Number(p.available_amount), 0)

  const q = normalize(search)
  function showSection(key) {
    setTab(key)
    setSearch("")
    setStateFilter("all")
    setKindFilter("all")
    setPayFilter("all")
  }

  const filteredOrders = ordersForSection(orders, tab).filter(o => {
    if (kindFilter !== "all" && o.kind !== kindFilter) return false
    if (stateFilter === "balance" && (o.status === "void" || Number(o.balance) <= 0)) return false
    if (stateFilter === "paid" && o.payment_status !== "paid") return false
    if (stateFilter === "no_charge" && o.payment_status !== "no_charge") return false
    if (!q) return true
    const text = [
      o.owner_name,
      o.owner_phone,
      o.pet_name,
      o.record_number,
      o.surgery_type_name,
      o.active_internal_document?.number,
      ...o.lines.map(l => l.description),
    ].filter(Boolean).join(" ")
    return normalize(text).includes(q)
  })

  const filteredPayments = payments.filter(p => {
    if (payFilter === "payment" && p.kind !== "payment") return false
    if (payFilter === "deposit" && p.kind !== "deposit") return false
    if (payFilter === "available" && Number(p.available_amount) <= 0) return false
    if (!q) return true
    return [p.owner_name, p.method, p.reference, p.surgery_label].some(v => normalize(v).includes(q))
  })

  const selectedOrder = selectedOrderId ? orders.find(o => o.id === selectedOrderId) : null

  return (
    <div className="mx-auto w-full max-w-6xl shrink-0 pb-6">
      <div className="flex flex-wrap items-center gap-3">
        {toggle}
        <h1 className="text-2xl font-semibold tracking-tight">Caja y ventas</h1>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className="secondary" onClick={() => setCreatingPayment(true)}>
            <Wallet size={16}/>Registrar cobro
          </button>
          <button type="button" className="primary" onClick={() => setCreatingSale(true)}>
            <ShoppingBag size={16}/>Nueva venta mostrador
          </button>
        </div>
      </div>

      {/* Estado de caja diaria (Apertura / Arqueo y Cierre) */}
      {openSession ? (
        <section aria-label="Caja diaria abierta"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                <Unlock size={13}/>Caja abierta · {shortDate(openSession.business_date)}
              </span>
              <span className="text-xs text-slate-600">
                Desde {formatDateTime(openSession.opened_at)} ({openSession.opened_by_name})
              </span>
            </div>
            <p className="text-xs text-slate-700">
              Fondo inicial: <strong>{ars(openSession.opening_amount)}</strong>
              {" · "}Efectivo esperado en cajón: <strong className="text-teal-900">{ars(openSession.expected_cash)}</strong>
              {" · "}Otros medios: <strong>{ars(openSession.expected_non_cash)}</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="secondary py-1.5 text-xs" onClick={() => setAddingMovement(true)}>
              <ArrowLeftRight size={14}/>Ingreso / Egreso
            </button>
            <button type="button" className="primary py-1.5 text-xs" onClick={() => setClosingCash(true)}>
              <Lock size={14}/>Cerrar caja del día
            </button>
          </div>
        </section>
      ) : (
        <section aria-label="Caja diaria cerrada"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
          <div>
            <p className="font-semibold text-slate-900">Caja diaria cerrada</p>
            <p className="text-xs text-slate-600">
              Abrí una nueva jornada con el fondo inicial de efectivo para controlar ingresos, egresos y el cierre diario.
            </p>
          </div>
          <button type="button" className="primary py-1.5 text-xs" onClick={() => setOpeningCash(true)}>
            <Unlock size={14}/>Abrir caja del día
          </button>
        </section>
      )}

      {/* KPIs */}
      <div className="my-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Cobrado hoy (neto)</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{ars(collectedToday)}</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Saldo pendiente</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
            {ars(totalBalance)}
          </p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Comandas abiertas</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{openOrdersCount}</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Señas y saldos a favor</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{ars(availableCreditTotal)}</p>
        </div>
      </div>

      {/* Pestañas principales */}
      <div role="tablist" aria-label="Vistas de caja" className="mb-4 flex gap-5 overflow-x-auto whitespace-nowrap border-b">
        {[
          ...Object.entries(orderSections).map(([key, title]) => [
            key, `${title} (${orders.filter(o => o.status === key).length})`,
            { open: Receipt, closed: ShoppingBag, void: X }[key],
          ]),
          ["payments", `Cobros y señas (${payments.length})`, Wallet],
          ["sessions", `Cierres diarios (${cashSessions.length})`, CalendarCheck2],
        ].map(([key, label, Icon]) => (
          <button key={key} id={`${idPrefix}-tab-${key}`} type="button" role="tab"
            aria-selected={tab === key}
            onClick={() => { if (key !== tab) showSection(key) }}
            className="flex items-center gap-1.5 border-b-2 border-transparent pb-3 text-sm font-semibold text-slate-600 aria-selected:border-teal-700 aria-selected:text-teal-800">
            <Icon size={16}/>{label}
          </button>
        ))}
      </div>

      {/* Filtros comunes */}
      {tab !== "sessions" && <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative w-full max-w-sm">
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-slate-500"/>
          <input type="search" value={search} onChange={e => setSearch(e.target.value)}
            aria-label="Buscar en caja"
            placeholder={orderSections[tab] ? "Buscar cliente, mascota, ítem o comprobante…" : "Buscar cliente, medio o referencia…"}
            className="field mt-0 pl-9"/>
        </label>

        {orderSections[tab] ? (
          <>
            {tab !== "void" && <div className="flex flex-wrap rounded-md bg-slate-100 p-1">
              {[
                ["all", "Todas"],
                ["balance", "Con saldo"],
                ["paid", "Saldadas"],
                ["no_charge", "Sin cargo"],
              ].map(([key, label]) => (
                <button key={key} type="button" aria-pressed={stateFilter === key}
                  onClick={() => setStateFilter(key)}
                  className="rounded px-2.5 py-1 text-xs font-medium aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm">
                  {label}
                </button>
              ))}
            </div>}
            <select aria-label="Filtrar por origen" value={kindFilter} onChange={e => setKindFilter(e.target.value)}
              className="field w-auto text-xs">
              <option value="all">Todos los orígenes</option>
              <option value="counter">Mostrador</option>
              <option value="consultation">Consultas</option>
              <option value="surgery">Cirugías</option>
            </select>
          </>
        ) : (
          <div className="flex flex-wrap rounded-md bg-slate-100 p-1">
            {[
              ["all", "Todos"],
              ["payment", "Cobros"],
              ["deposit", "Señas"],
              ["available", "Con disponible"],
            ].map(([key, label]) => (
              <button key={key} type="button" aria-pressed={payFilter === key}
                onClick={() => setPayFilter(key)}
                className="rounded px-2.5 py-1 text-xs font-medium aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm">
                {label}
              </button>
            ))}
          </div>
        )}
      </div>}

      {/* PANEL 1: COMANDAS Y VENTAS */}
      {orderSections[tab] && (
        <div role="tabpanel" aria-labelledby={`${idPrefix}-tab-${tab}`}
          tabIndex={0} className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr className="border-b">
                <th scope="col" className="px-4 py-3">{tab === "closed" ? "Cierre" : "Fecha"} / Origen</th>
                <th scope="col" className="px-4 py-3">Cliente / Paciente</th>
                <th scope="col" className="px-4 py-3">Detalle</th>
                <th scope="col" className="px-4 py-3 text-right">Total</th>
                <th scope="col" className="px-4 py-3 text-right">Saldo</th>
                <th scope="col" className="px-4 py-3">Estado</th>
                <th scope="col" className="px-4 py-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredOrders.map(o => {
                const [kLabel, kBadge] = orderKindLabels[o.kind] || [o.kind, "bg-slate-100"]
                const [sLabel, sBadge] = orderStatusStyles[o.status] || [o.status, "bg-slate-100"]
                const [pLabel, pBadge] = paymentStatusStyles[o.payment_status] || [o.payment_status, "bg-slate-100"]
                return (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <th scope="row" className="whitespace-nowrap px-4 py-3 font-normal">
                      <span className={"inline-block text-sm font-medium " + kBadge}>
                        {kLabel}
                      </span>
                      <p className="mt-1 text-xs text-slate-500">{formatDateTime(tab === "closed" ? o.closed_at || o.created_at : o.created_at)}</p>
                    </th>
                    <td className="profile-cell px-4 py-3">
                      <Link to={"/clientes/" + o.owner_id} className="profile-link font-semibold text-teal-800 hover:underline">
                        {o.owner_name}
                      </Link>
                      {o.pet_name ? (
                        <Link to={"/pacientes/" + o.pet_id} className="profile-extra block text-xs text-slate-600 hover:text-teal-800 hover:underline">
                          {o.pet_name} · {o.species}
                        </Link>
                      ) : (
                        <p className="text-xs text-slate-500">Venta de mostrador</p>
                      )}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-slate-700">
                      {o.lines.length ? (
                        <p className="truncate" title={o.lines.map(l => l.description).join(", ")}>
                          {o.lines.map(l => `${Number(l.quantity)}× ${l.description}`).join(" · ")}
                        </p>
                      ) : (
                        <span className="text-slate-400">Sin consumos aún</span>
                      )}
                      {o.active_internal_document && (
                        <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                          {o.active_internal_document.series}-{o.active_internal_document.number}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                      {ars(o.total)}
                    </td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${
                      Number(o.balance) > 0 && o.status !== "void" ? "text-slate-900" : "text-slate-600"
                    }`}>
                      {ars(o.balance)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className={"text-xs " + sBadge}>{sLabel}</span>
                        {sLabel !== pLabel && <span className={"rounded-full px-2 py-1 text-xs font-medium " + pBadge}>{pLabel}</span>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button type="button" className="secondary py-1 text-xs"
                        onClick={() => setSelectedOrderId(o.id)}>
                        Abrir
                      </button>
                    </td>
                  </tr>
                )
              })}
              {!filteredOrders.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-600">
                    No hay {tab === "void" ? "operaciones anuladas" : orderSections[tab].toLowerCase()} para esta selección.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* PANEL 2: COBROS Y SEÑAS */}
      {tab === "payments" && (
        <div role="tabpanel" aria-labelledby={`${idPrefix}-tab-payments`}
          tabIndex={0} className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[780px] border-collapse text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr className="border-b">
                <th scope="col" className="px-4 py-3">Fecha</th>
                <th scope="col" className="px-4 py-3">Cliente</th>
                <th scope="col" className="px-4 py-3">Tipo / Medio</th>
                <th scope="col" className="px-4 py-3 text-right">Recibido</th>
                <th scope="col" className="px-4 py-3 text-right">Aplicado</th>
                <th scope="col" className="px-4 py-3 text-right">Disponible</th>
                {isAdmin && <th scope="col" className="px-4 py-3 text-right">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredPayments.map(p => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <th scope="row" className="whitespace-nowrap px-4 py-3 text-xs font-normal text-slate-600">
                    {formatDateTime(p.paid_at)}
                    <p className="text-[11px] text-slate-500">Cobró {p.received_by_name}</p>
                  </th>
                  <td className="profile-cell px-4 py-3">
                    <Link to={"/clientes/" + p.owner_id} className="profile-link font-semibold text-teal-800 hover:underline">
                      {p.owner_name}
                    </Link>
                    {p.surgery_label && <p className="text-xs text-slate-500">{p.surgery_label}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className={`mr-1.5 rounded-full px-2 py-0.5 font-medium ${
                      p.kind === "deposit" ? "bg-slate-100 text-slate-900" : "bg-teal-50 text-teal-800"
                    }`}>
                      {p.kind === "deposit" ? "Seña" : "Cobro"}
                    </span>
                    <span className="font-medium text-slate-800">{p.method}</span>
                    {p.reference && <span className="ml-1.5 text-slate-500">Ref: {p.reference}</span>}
                    {Number(p.refunded_amount) > 0 && (
                      <p className="mt-0.5 text-[11px] text-red-700">Devuelto: {ars(p.refunded_amount)}</p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                    {ars(p.amount)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">
                    {ars(p.allocated_amount)}
                  </td>
                  <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${
                    Number(p.available_amount) > 0 ? "text-teal-800" : "text-slate-500"
                  }`}>
                    {ars(p.available_amount)}
                  </td>
                  {isAdmin && (
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {Number(p.available_amount) > 0 ? (
                        <button type="button" className="secondary py-1 text-xs text-red-700"
                          onClick={() => setRefundTarget(p)}>
                          <RotateCcw size={13}/>Devolver
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {!filteredPayments.length && (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="px-4 py-10 text-center text-slate-600">
                    No hay cobros ni señas registrados con ese filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* PANEL 3: CIERRES DIARIOS Y ARQUEOS */}
      {tab === "sessions" && (
        <div role="tabpanel" aria-labelledby={`${idPrefix}-tab-sessions`} className="space-y-5">
          {openSession && (
            <section className="space-y-4 rounded-xl border bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-slate-900">
                    Arqueo en vivo · Jornada {shortDate(openSession.business_date)}
                  </h2>
                  <p className="text-xs text-slate-600">
                    Se actualiza automáticamente con cada cobro, seña, devolución y movimiento de efectivo.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="secondary py-1.5 text-xs" onClick={() => setAddingMovement(true)}>
                    <ArrowLeftRight size={14}/>Movimiento efectivo
                  </button>
                  <button type="button" className="primary py-1.5 text-xs" onClick={() => setClosingCash(true)}>
                    <Lock size={14}/>Hacer arqueo y cerrar
                  </button>
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div tabIndex={0} role="region" aria-label="Desglose por medio de pago actual"
                  className="overflow-x-auto rounded-lg border">
                  <table className="w-full min-w-[360px] border-collapse text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr className="border-b">
                        <th scope="col" className="px-3 py-2">Medio</th>
                        <th scope="col" className="px-3 py-2 text-right">Cobros</th>
                        <th scope="col" className="px-3 py-2 text-right">Señas</th>
                        <th scope="col" className="px-3 py-2 text-right">Neto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(openSession.summary?.by_method || []).map(m => (
                        <tr key={m.method}>
                          <th scope="row" className="px-3 py-2 font-medium text-slate-900">{m.method}</th>
                          <td className="px-3 py-2 text-right tabular-nums">{ars(m.payments)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{ars(m.deposits)}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{ars(m.net)}</td>
                        </tr>
                      ))}
                      {!(openSession.summary?.by_method || []).length && (
                        <tr><td colSpan={4} className="px-3 py-5 text-center text-slate-500">Todavía no hubo cobros en esta jornada.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="space-y-2 rounded-lg border bg-slate-50/70 p-3.5 text-xs">
                  <p className="font-semibold uppercase tracking-wide text-slate-600">
                    Movimientos manuales de efectivo ({(openSession.movements || []).length})
                  </p>
                  {!(openSession.movements || []).length ? (
                    <p className="py-3 text-slate-500">Sin retiros ni refuerzos de cambio cargados hoy.</p>
                  ) : (
                    <div className="divide-y rounded-lg border bg-white">
                      {openSession.movements.map(m => (
                        <div key={m.id} className="flex items-center justify-between gap-2 px-3 py-2">
                          <div className="min-w-0">
                            <span className={`mr-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              m.kind === "in" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                            }`}>
                              {m.kind === "in" ? "Ingreso" : "Egreso"}
                            </span>
                            <span className="font-medium text-slate-900">{m.description}</span>
                          </div>
                          <strong className={`shrink-0 tabular-nums ${m.kind === "in" ? "text-emerald-700" : "text-red-700"}`}>
                            {m.kind === "in" ? "+" : "−"}{ars(m.amount)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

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
                    ? ["Abierta", "bg-emerald-100 text-emerald-800"]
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
                            onClick={() => setViewingSessionId(s.id)}>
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
        </div>
      )}

      {creatingSale && (
        <CounterSaleModal
          clients={clients}
          items={items}
          close={() => setCreatingSale(false)}
          onSubmit={async body => {
            const created = await onCreateCounterSale(body)
            showSection(created.status)
            setSelectedOrderId(created.id)
          }}
        />
      )}

      {creatingPayment && (
        <NewPaymentModal
          clients={clients}
          orders={orders}
          close={() => setCreatingPayment(false)}
          onSubmit={onCreatePayment}
        />
      )}

      {refundTarget && (
        <RefundModal
          payment={refundTarget}
          close={() => setRefundTarget(null)}
          onSubmit={onRefundPayment}
        />
      )}

      {openingCash && (
        <OpenCashModal
          close={() => setOpeningCash(false)}
          onSubmit={onOpenCash}
        />
      )}

      {addingMovement && openSession && (
        <CashMovementModal
          session={openSession}
          close={() => setAddingMovement(false)}
          onSubmit={onAddCashMovement}
        />
      )}

      {closingCash && openSession && (
        <CloseCashModal
          session={openSession}
          openOrdersCount={openOrdersCount}
          close={() => setClosingCash(false)}
          onSubmit={async (sessionId, body) => {
            const closed = await onCloseCash(sessionId, body)
            setViewingSessionId(closed.id)
          }}
        />
      )}

      {viewingSession && (
        <CashSessionDetailModal
          session={viewingSession}
          close={() => setViewingSessionId(null)}
        />
      )}

      {selectedOrder && (
        <OrderModal
          order={selectedOrder}
          account={account}
          items={items}
          clientCredits={payments}
          onAddLine={onAddLine}
          onDeleteLine={onDeleteLine}
          onImportEstimate={onImportEstimate}
          onCloseOrder={async (...args) => {
            const updated = await onCloseOrder(...args)
            showSection("closed")
            return updated
          }}
          onVoidOrder={async (...args) => {
            const updated = await onVoidOrder(...args)
            showSection("void")
            return updated
          }}
          onCreatePayment={onCreatePayment}
          onAllocatePayment={onAllocatePayment}
          onReverseAllocation={onReverseAllocation}
          onIssueInternalDoc={onIssueInternalDoc}
          onVoidInternalDoc={onVoidInternalDoc}
          onRegisterInvoice={onRegisterInvoice}
          onVoidInvoice={onVoidInvoice}
          close={() => setSelectedOrderId(null)}
        />
      )}
    </div>
  )
}
