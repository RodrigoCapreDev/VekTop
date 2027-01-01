import CashTransferModal from "../components/billing/CashTransferModal"
import CashRegisterSelector from "../components/billing/CashRegisterSelector"
import CashRegistersModal from "../components/billing/CashRegistersModal"
import React, { useEffect, useId, useRef, useState } from "react"
import { Link, useOutletContext, useSearchParams } from "react-router-dom"
import {
  AlertTriangle, ArrowLeftRight, ArrowUpFromLine, Lock, Receipt, RefreshCw, RotateCcw,
  Search, ShoppingBag, SlidersHorizontal, Unlock, Wallet, X,
} from "lucide-react"
import { localDay } from "../data/mockData"
import { shortDate } from "../data/patients"
import {
  ars, formatDateTime, localDayOf, orderKindLabels, orderStatusStyles,
  paymentStatusStyles, orderSections, ordersForSection,
} from "../data/billing"
import { externalCloseNotice, pickOpenSession } from "../data/cashSelection"
import CounterSaleModal from "../components/billing/CounterSaleModal"
import NewPaymentModal from "../components/billing/NewPaymentModal"
import OrderModal from "../components/billing/OrderModal"
import PaymentDetailModal from "../components/billing/PaymentDetailModal"
import CashRegisterPanel from "../components/billing/CashRegisterPanel"
import {
  CashMovementModal, CashSessionDetailModal, CloseCashModal, OpenCashModal,
} from "../components/billing/CashSessionModals"

const normalize = value =>
  (value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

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
  cashRegisters = [],
  onSaveCashRegister,
  onTransferCash, onReloadCash, onOpenCash,
  onAddCashMovement,
  onCloseCash,
  onCreateCounterSale,
  onAddLine,
  onDeleteLine,
  onImportEstimate,
  onCloseOrder,
  onCheckoutOrder,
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
  const [searchParams, setSearchParams] = useSearchParams()
  const isAdmin = account?.role === "admin"

  const validViews = new Set(["caja", "open", "closed", "void", "payments"])
  const rawView = searchParams.get("vista")
  const normalizedView = rawView === "sessions" ? "caja" : rawView
  const tab = validViews.has(normalizedView) ? normalizedView : "caja"
  const cashSubTab = searchParams.get("tipo") === "otras" ? "other" : "daily"
  const [search, setSearch] = useState("")
  const [stateFilter, setStateFilter] = useState("all")
  const [kindFilter, setKindFilter] = useState("all")
  const [payFilter, setPayFilter] = useState("all")

  useEffect(() => {
    setSearch("")
    setStateFilter("all")
    setKindFilter("all")
    setPayFilter("all")
  }, [tab])

  const [selectedOrderId, setSelectedOrderId] = useState(null)
  const comandaParam = searchParams.get("comanda")

  useEffect(() => {
    if (comandaParam && orders.some(o => o.id === comandaParam)) {
      setSelectedOrderId(comandaParam)
    }
  }, [comandaParam, orders])

  function closeOrderModal() {
    setSelectedOrderId(null)
    if (searchParams.has("comanda")) {
      const next = new URLSearchParams(searchParams)
      next.delete("comanda")
      setSearchParams(next, { replace: true })
    }
  }
  const [selectedPaymentId, setSelectedPaymentId] = useState(null)
  const [creatingSale, setCreatingSale] = useState(false)
  const [creatingPayment, setCreatingPayment] = useState(false)
  const [refundTarget, setRefundTarget] = useState(null)
  const [openingCash, setOpeningCash] = useState(null)
  const [managingRegisters, setManagingRegisters] = useState(false)
  const [addingMovement, setAddingMovement] = useState(false)
  const [closingSessionId, setClosingSessionId] = useState(null)
  const [viewingSessionId, setViewingSessionId] = useState(null)

  const dailyCashKey = "vetline.activeDailyCash." + (account?.user_id || account?.user)
  const periodicCashKey = "vetline.activePeriodicCash." + (account?.user_id || account?.user)
  const [selectedDailyCash, selectDailyCash] = useState(() => sessionStorage.getItem(dailyCashKey))
  const [selectedPeriodicCash, selectPeriodicCash] = useState(() => sessionStorage.getItem(periodicCashKey))
  const lastDailyRef = useRef(null)
  const lastPeriodicRef = useRef(null)
  const locallyClosedIdRef = useRef(null)
  function setSelectedDaily(id) {
    sessionStorage.setItem(dailyCashKey, id)
    selectDailyCash(id)
    setCashNotice(null)
  }
  function setSelectedPeriodic(id) {
    sessionStorage.setItem(periodicCashKey, id)
    selectPeriodicCash(id)
    setCashNotice(null)
  }
  const [transfer, setTransfer] = useState(null)
  const [cashNotice, setCashNotice] = useState(null)
  const registers = cashSessions.filter(s => s.status === "open")
  const operableSessions = registers.filter(s => !s.is_previous_day)
  const dailyCatalog = cashRegisters.filter(r => r.kind !== "periodic")
  const periodicCatalog = cashRegisters.filter(r => r.kind === "periodic")
  const dailyOpen = registers.filter(s => s.register_kind !== "periodic")
  const dailyToday = dailyOpen.filter(s => !s.is_previous_day)
  const periodicOpen = registers.filter(s => s.register_kind === "periodic")
  const dailyHistory = cashSessions.filter(s => s.register_kind !== "periodic")
  const periodicHistory = cashSessions.filter(s => s.register_kind === "periodic")

  const activeDailySession = pickOpenSession(dailyOpen, selectedDailyCash, true)
  const activePeriodicSession = pickOpenSession(periodicOpen, selectedPeriodicCash, false)
  const activePanelSession = cashSubTab === "other" ? activePeriodicSession : activeDailySession

  useEffect(() => {
    const previous = lastDailyRef.current
    const message = externalCloseNotice(
      previous, activeDailySession, cashSessions, locallyClosedIdRef.current, "daily"
    )
    if (message) setCashNotice({ text: message, warn: true })
    if (previous && locallyClosedIdRef.current === previous.id && activeDailySession?.id !== previous.id) {
      locallyClosedIdRef.current = null
    }
    lastDailyRef.current = activeDailySession
      ? { id: activeDailySession.id, name: activeDailySession.name }
      : null
    if (activeDailySession && selectedDailyCash !== activeDailySession.id) {
      sessionStorage.setItem(dailyCashKey, activeDailySession.id)
      selectDailyCash(activeDailySession.id)
    } else if (!activeDailySession && selectedDailyCash) {
      sessionStorage.removeItem(dailyCashKey)
      selectDailyCash("")
    }
  }, [activeDailySession, cashSessions, dailyCashKey, selectedDailyCash])

  useEffect(() => {
    const previous = lastPeriodicRef.current
    const message = externalCloseNotice(
      previous, activePeriodicSession, cashSessions, locallyClosedIdRef.current, "periodic"
    )
    if (message && tab === "caja" && cashSubTab === "other") {
      setCashNotice({ text: message, warn: true })
    }
    if (previous && locallyClosedIdRef.current === previous.id && activePeriodicSession?.id !== previous.id) {
      locallyClosedIdRef.current = null
    }
    lastPeriodicRef.current = activePeriodicSession
      ? { id: activePeriodicSession.id, name: activePeriodicSession.name }
      : null
    if (activePeriodicSession && selectedPeriodicCash !== activePeriodicSession.id) {
      sessionStorage.setItem(periodicCashKey, activePeriodicSession.id)
      selectPeriodicCash(activePeriodicSession.id)
    } else if (!activePeriodicSession && selectedPeriodicCash) {
      sessionStorage.removeItem(periodicCashKey)
      selectPeriodicCash("")
    }
  }, [activePeriodicSession, cashSessions, cashSubTab, periodicCashKey, selectedPeriodicCash, tab])

  const paymentSession =
    (activeDailySession && !activeDailySession.is_previous_day ? activeDailySession : null) ||
    dailyToday[0] ||
    null
  const pendingDaily = dailyOpen.find(s => s.is_previous_day) || null
  const otherPendingDaily = dailyOpen.filter(s => s.is_previous_day && s.id !== activeDailySession?.id)
  const withCash = body => (paymentSession ? { ...body, cash_session_id: paymentSession.id } : body)
  const dailyTotalCash = dailyToday.reduce((sum, s) => sum + Math.round(Number(s.expected_cash) * 100), 0) / 100
  const periodicTotalCash = periodicOpen.reduce((sum, s) => sum + Math.round(Number(s.expected_cash) * 100), 0) / 100
  const viewingSession = viewingSessionId ? cashSessions.find(s => s.id === viewingSessionId) : null
  const closingSession = closingSessionId ? registers.find(s => s.id === closingSessionId) : null

  function showCashTab(nextSub) {
    setCashNotice(null)
    if (nextSub === "other") {
      setSearchParams({ vista: "caja", tipo: "otras" }, { replace: true })
    } else {
      setSearchParams({ vista: "caja" }, { replace: true })
    }
  }

  function handleSelectSession(id) {
    const picked = registers.find(s => s.id === id)
    if (picked?.register_kind === "periodic") {
      setSelectedPeriodic(id)
      if (tab !== "caja" || cashSubTab !== "other") showCashTab("other")
    } else {
      setSelectedDaily(id)
    }
  }

  const todayDate = localDay()
  const collectedToday = payments
    .filter(p => localDayOf(p.paid_at) === todayDate)
    .reduce((sum, p) => sum + Number(p.amount) - Number(p.refunded_amount), 0)
  const totalBalance = orders
    .filter(o => o.status !== "void")
    .reduce((sum, o) => sum + Number(o.balance), 0)
  const openOrdersCount = orders.filter(o => o.status === "open").length
  const availableCreditTotal = payments.reduce((sum, p) => sum + Number(p.available_amount), 0)

  const q = normalize(search)
  function showSection(key) {
    setSearchParams({ vista: key }, { replace: true })
  }

  const viewMeta = {
    caja: ["Cajas y caja diaria", "Puestos de cobro fijos de la clínica y jornadas diarias con arqueo"],
    open: ["Comandas abiertas", "Consumos en curso pendientes de cierre para pasar a venta"],
    closed: ["Ventas", "Comandas cerradas y ventas directas con importes congelados"],
    void: ["Anuladas", "Operaciones anuladas con registro de auditoría"],
    payments: ["Cobros y señas", "Ingresos registrados, señas quirúrgicas y devoluciones"],
  }
  const [viewTitle, viewSubtitle] = viewMeta[tab] || ["Facturación", ""]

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
  const selectedPayment = selectedPaymentId ? payments.find(p => p.id === selectedPaymentId) : null
  const ordersById = new Map(orders.map(o => [o.id, o]))

  return (
    <div className="w-full shrink-0">
      <div className="flex flex-wrap items-center gap-3">
        {toggle}
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{viewTitle}</h1>
          <p className="text-xs text-slate-600">{viewSubtitle}</p>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" className="secondary" onClick={() => setCreatingPayment(true)}>
            <Wallet size={16}/>Registrar cobro
          </button>
          <button type="button" className="primary" onClick={() => setCreatingSale(true)}>
            <ShoppingBag size={16}/>Nueva venta mostrador
          </button>
        </div>
      </div>

      {/* Sub-apartados de Caja: Caja diaria (principal) vs Otras cajas (mensual / pozo) */}
      {tab === "caja" && (
        <div className="mt-4 flex flex-wrap items-center gap-5 border-b text-sm">
          <button
            type="button"
            aria-pressed={cashSubTab === "daily"}
            onClick={() => showCashTab("daily")}
            className="flex items-center gap-2 border-b-2 border-transparent pb-2.5 font-medium text-slate-600 hover:text-slate-900 aria-pressed:border-teal-700 aria-pressed:text-teal-700">
            Caja diaria
            {pendingDaily ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                Cierre pendiente
              </span>
            ) : dailyToday.length > 0 ? (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                {dailyToday.length > 1 ? `${dailyToday.length} abiertas` : "Abierta"}
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                Cerrada
              </span>
            )}
          </button>
          <button
            type="button"
            aria-pressed={cashSubTab === "other"}
            onClick={() => showCashTab("other")}
            className="flex items-center gap-2 border-b-2 border-transparent pb-2.5 font-medium text-slate-600 hover:text-slate-900 aria-pressed:border-teal-700 aria-pressed:text-teal-700">
            Otras cajas
            {(periodicOpen.length > 0 || periodicCatalog.filter(r => r.active).length > 0) && (
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                periodicOpen.length > 0 ? "bg-sky-100 text-sky-900" : "bg-slate-100 text-slate-600"
              }`}>
                {periodicOpen.length > 0 ? periodicOpen.length : periodicCatalog.filter(r => r.active).length}
              </span>
            )}
          </button>
          <button
            type="button"
            className="secondary ml-auto mb-2 py-1 text-xs"
            onClick={() => setManagingRegisters(true)}>
            <SlidersHorizontal size={14}/>Administrar cajas
          </button>
        </div>
      )}

      {/* Barra única de selector y acciones operativas */}
      <div className={`flex flex-wrap items-center gap-2.5 text-sm ${tab === "caja" ? "mt-3.5" : "mt-4 border-t pt-3.5"}`}>
        {tab === "caja" && cashSubTab === "other" ? (
          <CashRegisterSelector
            registers={periodicCatalog}
            openSessions={periodicOpen}
            allSessions={periodicHistory}
            activeSession={activePeriodicSession}
            defaultLabel="Caja periódica"
            emptyLabel="Sin caja periódica abierta"
            onSelectSession={handleSelectSession}
            onOpenRegister={regId => setOpeningCash({ registerId: regId })}
            onManageRegisters={() => setManagingRegisters(true)}
          />
        ) : (
          <CashRegisterSelector
            registers={dailyCatalog}
            openSessions={dailyOpen}
            allSessions={dailyHistory}
            activeSession={tab === "caja" ? activeDailySession : (paymentSession || pendingDaily || null)}
            defaultLabel="Caja diaria"
            emptyLabel="Sin caja diaria abierta"
            onSelectSession={handleSelectSession}
            onOpenRegister={regId => setOpeningCash({ registerId: regId })}
            onManageRegisters={() => setManagingRegisters(true)}
          />
        )}
        {tab === "caja" ? (
          <>
            {cashSubTab === "daily" && otherPendingDaily.map(s => (
              <button
                key={s.id}
                type="button"
                onClick={() => handleSelectSession(s.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100">
                <AlertTriangle size={13}/>
                <span>Cierre pendiente: {s.name} ({shortDate(s.business_date)})</span>
              </button>
            ))}
            {cashSubTab === "daily" && dailyToday.length > 1 && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-teal-100 bg-teal-50/50 px-2.5 py-1.5 text-xs text-teal-900">
                <span>Efectivo diario ({dailyToday.length} cajas)</span>
                <strong className="tabular-nums text-teal-950">{ars(dailyTotalCash)}</strong>
              </div>
            )}
            {cashSubTab === "other" && periodicOpen.length > 1 && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-sky-100 bg-sky-50/60 px-2.5 py-1.5 text-xs text-sky-900">
                <span>Efectivo ({periodicOpen.length} cajas)</span>
                <strong className="tabular-nums text-sky-950">{ars(periodicTotalCash)}</strong>
              </div>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="secondary py-1.5 text-xs"
                onClick={() => onReloadCash()
                  .then(() => setCashNotice({ text: "Saldos actualizados.", warn: false }))
                  .catch(e => setCashNotice({ text: e.message, warn: true }))}>
                <RefreshCw size={14}/>Actualizar
              </button>
              {activePanelSession && !activePanelSession.is_previous_day && (operableSessions.length > 1 || activePanelSession.supports_opening_transfer) && (
                <button
                  type="button"
                  className="secondary py-1.5 text-xs"
                  onClick={() => operableSessions.length > 1 ? setTransfer("single") : setOpeningCash({ initialSource: activePanelSession.id })}>
                  <ArrowLeftRight size={14}/>Transferir
                </button>
              )}
              {activePanelSession && !activePanelSession.is_previous_day && Number(activePanelSession.expected_cash) > 0 && (
                <button
                  type="button"
                  className="secondary py-1.5 text-xs"
                  onClick={() => setTransfer("pool")}>
                  <ArrowUpFromLine size={14}/>Retirar efectivo
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="hidden text-xs text-slate-500 sm:inline">
              {paymentSession
                ? `Los cobros y devoluciones se registran en ${paymentSession.name}.`
                : "Los cobros se imputan en una caja diaria abierta hoy."}
            </span>
            <button type="button" className="secondary py-1.5 text-xs" onClick={() => showCashTab("daily")}>
              Ver caja diaria
            </button>
          </div>
        )}
      </div>
      {cashNotice && (tab === "caja" || cashNotice.warn) && (
        <p role="status" className={`mt-2 text-xs font-medium ${cashNotice.warn ? "text-amber-800" : "text-teal-800"}`}>
          {cashNotice.text}
        </p>
      )}
      {transfer && activePanelSession && <CashTransferModal registers={operableSessions} active={activePanelSession} pool={transfer === "pool"}
        close={() => setTransfer(null)} onSubmit={async body => {
          const receipt = await onTransferCash(body)
          if (transfer === "pool") {
            setCashNotice({
              text: "Retiro registrado en " + activePanelSession.name + " · Retiro " + ars(receipt.total) + " · Fondo restante " + ars(body.change_left),
              warn: false,
            })
            return
          }
          setCashNotice({
            text: ars(receipt.total) + " transferidos a " + operableSessions.find(s => s.id === body.destination).name + ".",
            warn: false,
          })
        }}/>}
      {/* Aviso compacto solo si no hay ninguna caja diaria abierta hoy (en las vistas fuera de Caja) */}
      {tab !== "caja" && !paymentSession && (
        <section aria-label="Aviso de caja diaria"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-sm">
          <p className="text-xs text-amber-950">
            {pendingDaily
              ? `Quedó abierta la caja diaria ${pendingDaily.name} del ${shortDate(pendingDaily.business_date)}. Cerrala antes de abrir la jornada de hoy.`
              : "No hay una caja diaria abierta hoy. Abrila para llevar el registro de cobros e ingresos del día."}
          </p>
          <button type="button" className="primary py-1 text-xs"
            onClick={() => pendingDaily ? setClosingSessionId(pendingDaily.id) : setOpeningCash({ kindFilter: "daily" })}>
            {pendingDaily
              ? <><Lock size={13}/>Cerrar {pendingDaily.name}</>
              : <><Unlock size={13}/>Abrir caja diaria</>}
          </button>
        </section>
      )}

      {/* APARTADO DEDICADO DE CAJA */}
      {tab === "caja" && (
        <div className="mt-4">
          <CashRegisterPanel
            key={cashSubTab}
            mode={cashSubTab === "other" ? "periodic" : "daily"}
            cashRegisters={cashRegisters}
            openSession={activePanelSession}
            cashSessions={cashSessions}
            payments={payments}
            orders={orders}
            onOpenCash={() => setOpeningCash({ kindFilter: cashSubTab === "other" ? "periodic" : "daily" })}
            onOpenRegister={regId => setOpeningCash({ registerId: regId })}
            onAddMovement={() => setAddingMovement(true)}
            onCloseCash={() => activePanelSession && setClosingSessionId(activePanelSession.id)}
            onViewSession={id => setViewingSessionId(id)}
            onViewPayment={id => setSelectedPaymentId(id)}
            onViewOrder={id => setSelectedOrderId(id)}
          />
        </div>
      )}

      {/* KPIs operativos para Comandas / Ventas / Cobros */}
      {tab !== "caja" && <div className="my-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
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
      </div>}

      {/* Filtros comunes */}
      {tab !== "caja" && <div className="mb-4 flex flex-wrap items-center gap-3">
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

      {/* PANEL 1: COMANDAS / VENTAS / ANULADAS */}
      {orderSections[tab] && (
        <div role="region" aria-label={viewTitle}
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
                      {o.veterinarian_name && (
                        <p className="text-[11px] text-slate-600">{o.veterinarian_name}</p>
                      )}
                      <p className="mt-0.5 text-xs text-slate-500">{formatDateTime(tab === "closed" ? o.closed_at || o.created_at : o.created_at)}</p>
                    </th>
                    <td className="px-4 py-3">
                      {o.owner_id ? (
                        <Link to={"/clientes/" + o.owner_id} className="font-semibold text-teal-800 hover:underline">
                          {o.owner_name}
                        </Link>
                      ) : (
                        <span className="font-semibold text-slate-800">{o.owner_name || "Consumidor final"}</span>
                      )}
                      {o.pet_name ? (
                        <Link to={"/pacientes/" + o.pet_id} className="block text-xs text-slate-600 hover:text-teal-800 hover:underline">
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
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {o.active_internal_document && (
                          <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                            {o.active_internal_document.series}-{o.active_internal_document.number}
                          </span>
                        )}
                        {Number(o.discount_total || 0) > 0 && (
                          <span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800">
                            Desc. −{ars(o.discount_total)}
                          </span>
                        )}
                      </div>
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        {tab === "open" && o.kind === "consultation" && o.encounter_status === "closed" ? (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                            Lista para cobrar
                          </span>
                        ) : tab === "open" && o.kind === "consultation" && o.encounter_status === "open" ? (
                          <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-900">
                            En consultorio
                          </span>
                        ) : tab === "open" ? (
                          <span className={"text-xs font-medium " + sBadge}>{sLabel}</span>
                        ) : null}
                        {(tab !== "open" || o.payment_status !== "unpaid") && (
                          <span className={"rounded-full px-2.5 py-0.5 text-xs font-medium " + pBadge}>{pLabel}</span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button type="button" className={tab === "open" ? "primary py-1 text-xs" : "secondary py-1 text-xs"}
                        onClick={() => setSelectedOrderId(o.id)}>
                        {tab === "open" ? "Facturar" : tab === "closed" ? "Ver venta" : "Abrir"}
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
        <div role="region" aria-label="Cobros y señas"
          tabIndex={0} className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr className="border-b">
                <th scope="col" className="px-4 py-3">Fecha</th>
                <th scope="col" className="px-4 py-3">Cliente</th>
                <th scope="col" className="px-4 py-3">Tipo / Medio</th>
                <th scope="col" className="px-4 py-3">Venta asociada</th>
                <th scope="col" className="px-4 py-3 text-right">Recibido</th>
                <th scope="col" className="px-4 py-3 text-right">Disponible</th>
                <th scope="col" className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredPayments.map(p => {
                const activeAllocs = (p.allocations || []).filter(a => !a.reversed_at)
                const linkedOrders = []
                const seenIds = new Set()
                for (const a of activeAllocs) {
                  if (seenIds.has(a.order_id)) continue
                  seenIds.add(a.order_id)
                  const ord = ordersById.get(a.order_id)
                  if (ord) linkedOrders.push(ord)
                }
                const primaryOrder = linkedOrders.length === 1 ? linkedOrders[0] : null
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <th scope="row" className="whitespace-nowrap px-4 py-3 text-xs font-normal text-slate-600">
                      {formatDateTime(p.paid_at)}
                      <p className="text-[11px] text-slate-500">Cobró {p.received_by_name}</p>
                    </th>
                    <td className="px-4 py-3">
                      {p.owner_id ? (
                        <Link to={"/clientes/" + p.owner_id} className="font-semibold text-teal-800 hover:underline">
                          {p.owner_name}
                        </Link>
                      ) : (
                        <span className="font-semibold text-slate-800">{p.owner_name || "Consumidor final"}</span>
                      )}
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
                    <td className="px-4 py-3 text-xs">
                      {primaryOrder ? (
                        <button
                          type="button"
                          onClick={() => setSelectedOrderId(primaryOrder.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/60 px-2 py-1 font-medium text-teal-900 hover:bg-teal-100/70">
                          <Receipt size={12}/>
                          {primaryOrder.status === "closed" ? "Venta" : "Comanda"} · {orderKindLabels[primaryOrder.kind]?.[0] || primaryOrder.kind}
                          {primaryOrder.pet_name ? ` · ${primaryOrder.pet_name}` : ""}
                        </button>
                      ) : linkedOrders.length > 1 ? (
                        <button
                          type="button"
                          onClick={() => setSelectedPaymentId(p.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/60 px-2 py-1 font-medium text-teal-900 hover:bg-teal-100/70">
                          <Receipt size={12}/>{linkedOrders.length} ventas
                        </button>
                      ) : (
                        <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          {p.kind === "deposit" ? "Seña sin aplicar" : "Saldo a favor"}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                      {ars(p.amount)}
                      {Number(p.allocated_amount) > 0 && (
                        <p className="text-[11px] font-normal text-slate-500">Aplic.: {ars(p.allocated_amount)}</p>
                      )}
                    </td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${
                      Number(p.available_amount) > 0 ? "text-teal-800" : "text-slate-500"
                    }`}>
                      {ars(p.available_amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" className="secondary py-1 text-xs"
                          onClick={() => setSelectedPaymentId(p.id)}>
                          Ver detalle
                        </button>
                        {isAdmin && Number(p.available_amount) > 0 && (
                          <button type="button" className="secondary py-1 text-xs text-red-700"
                            onClick={() => setRefundTarget(p)}>
                            <RotateCcw size={13}/>Devolver
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!filteredPayments.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-600">
                    No hay cobros ni señas registrados con ese filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {creatingSale && (
        <CounterSaleModal
          clients={clients}
          items={items}
          close={() => setCreatingSale(false)}
          onSubmit={async body => {
            const created = await onCreateCounterSale(withCash(body))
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
          onCreatePayment={body => onCreatePayment(withCash(body))}
          onCheckoutOrder={async (orderId, payload) => {
            const updated = await onCheckoutOrder(orderId, withCash(payload))
            if (payload?.close && updated?.status === "closed" && tab === "open") {
              showSection("closed")
            }
            return updated
          }}
          onOpenOrder={id => setSelectedOrderId(id)}
        />
      )}

      {refundTarget && (
        <RefundModal
          payment={refundTarget}
          close={() => setRefundTarget(null)}
          onSubmit={(id, amount, reason) => onRefundPayment(id, amount, reason, paymentSession?.id)}
        />
      )}

      {openingCash && (
        <OpenCashModal
          registers={cashRegisters}
          initialRegisterId={openingCash.registerId || ""}
          kindFilter={openingCash.kindFilter || ""}
          defaultKind={openingCash.kindFilter || (cashSubTab === "other" ? "periodic" : "daily")}
          openSessions={registers}
          sources={operableSessions.filter(s => s.supports_opening_transfer)}
          initialSource={openingCash.initialSource || ""}
          history={cashSessions}
          onCreateRegister={onSaveCashRegister}
          close={() => setOpeningCash(null)}
          onSubmit={async body => {
            const opened = await onOpenCash(body)
            if (opened.register_kind === "periodic") {
              setSelectedPeriodic(opened.id)
              if (tab === "caja") showCashTab("other")
            } else {
              setSelectedDaily(opened.id)
              if (tab === "caja") showCashTab("daily")
            }
          }}
        />
      )}

      {managingRegisters && (
        <CashRegistersModal
          registers={cashRegisters}
          openSessions={registers}
          allSessions={cashSessions}
          isAdmin={isAdmin}
          onSaveRegister={onSaveCashRegister}
          onOpenRegister={regId => setOpeningCash({ registerId: regId })}
          close={() => setManagingRegisters(false)}
        />
      )}

      {addingMovement && activePanelSession && (
        <CashMovementModal
          session={activePanelSession}
          close={() => setAddingMovement(false)}
          onSubmit={onAddCashMovement}
        />
      )}

      {closingSession && (
        <CloseCashModal
          session={closingSession}
          openOrdersCount={openOrdersCount}
          close={() => setClosingSessionId(null)}
          onSubmit={async (sessionId, body) => {
            locallyClosedIdRef.current = sessionId
            try {
              const closed = await onCloseCash(sessionId, body)
              setCashNotice(null)
              setViewingSessionId(closed.id)
            } catch (err) {
              locallyClosedIdRef.current = null
              throw err
            }
          }}
        />
      )}

      {viewingSession && (
        <CashSessionDetailModal
          session={viewingSession}
          close={() => setViewingSessionId(null)}
        />
      )}

      {selectedPayment && (
        <PaymentDetailModal
          payment={selectedPayment}
          orders={orders}
          isAdmin={isAdmin}
          onOpenOrder={id => setSelectedOrderId(id)}
          onAllocatePayment={onAllocatePayment}
          onRefund={pay => setRefundTarget(pay)}
          close={() => setSelectedPaymentId(null)}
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
          onCheckoutOrder={async (orderId, payload) => {
            const updated = await onCheckoutOrder(orderId, withCash(payload))
            if (payload?.close && updated?.status === "closed") {
              showSection("closed")
            }
            return updated
          }}
          onVoidOrder={async (...args) => {
            const updated = await onVoidOrder(...args)
            showSection("void")
            return updated
          }}
          onCreatePayment={body => onCreatePayment(withCash(body))}
          onAllocatePayment={onAllocatePayment}
          onReverseAllocation={onReverseAllocation}
          onIssueInternalDoc={onIssueInternalDoc}
          onVoidInternalDoc={onVoidInternalDoc}
          onRegisterInvoice={onRegisterInvoice}
          onVoidInvoice={onVoidInvoice}
          close={closeOrderModal}
        />
      )}
    </div>
  )
}
