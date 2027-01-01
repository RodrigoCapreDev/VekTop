import { watchVisible } from "../watchVisible"
import LoadingState from "../components/LoadingState"
import React, { useEffect, useRef, useState } from "react"
import { authenticatedRequest as api } from "../useSession"
import BillingPage from "./BillingPage"

export default function BillingDirectory({ account }) {
  const sequence = useRef(0)
  const [stale, setStale] = useState(false)
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([
      api("orders"),
      api("payments"),
      api("clients"),
      api("items"),
      api("cash-sessions"),
      api("cash-sessions/registers"),
    ]).then(([orders, payments, clients, items, cashSessions, cashRegisters]) => {
      if (active) setData({ orders, payments, clients, items, cashSessions, cashRegisters })
    }).catch(err => {
      if (active) setError(err.message)
    })
    return () => { active = false }
  }, [refresh])

  async function readBalances() {
    const [orders, payments, cashSessions, cashRegisters] = await Promise.all([
      api("orders"), api("payments"), api("cash-sessions"), api("cash-sessions/registers"),
    ])
    return { orders, payments, cashSessions, cashRegisters }
  }

  async function reload() {
    const id = ++sequence.current
    const balances = await readBalances()
    if (id !== sequence.current) return
    setData(current => current && { ...current, ...balances })
    setStale(false)
  }

  const ready = Boolean(data)
  useEffect(() => {
    if (!ready) return
    let revision
    return watchVisible(async () => {
      const id = sequence.current
      const result = await api("cash-sessions/registers?revision=1")
      // Older API versions return the register list, so refresh unconditionally.
      const next = Array.isArray(result) ? null : JSON.stringify(result)
      if (id !== sequence.current) return
      if (next && next === revision) return () => setStale(false)
      const balances = await readBalances()
      return () => {
        if (id !== sequence.current) return
        revision = next
        setData(current => current && { ...current, ...balances })
        setStale(false)
      }
    }, () => setStale(true), false)
  }, [ready])

  async function createCounterSale(body) {
    const created = await api("orders", body)
    await reload()
    return created
  }

  async function addLine(orderId, body) {
    const updated = await api(`orders/${orderId}/lines`, body)
    await reload()
    return updated
  }

  async function deleteLine(orderId, lineId) {
    const updated = await api(`orders/${orderId}/lines/${lineId}`, undefined, "DELETE")
    await reload()
    return updated
  }

  async function importEstimate(orderId) {
    const updated = await api(`orders/${orderId}/import-estimate`, {})
    await reload()
    return updated
  }

  async function closeOrder(orderId, reason) {
    const updated = await api(`orders/${orderId}/close`, { reason })
    await reload()
    return updated
  }

  async function checkoutOrder(orderId, body) {
    const updated = await api(`orders/${orderId}/checkout`, body)
    await reload()
    return updated
  }

  async function voidOrder(orderId, reason) {
    const updated = await api(`orders/${orderId}/void`, { reason })
    await reload()
    return updated
  }

  async function createPayment(body) {
    const created = await api("payments", body)
    await reload()
    return created
  }

  async function allocatePayment(paymentId, orderId, amount = null) {
    const body = amount !== null ? { order_id: orderId, amount } : { order_id: orderId }
    const updated = await api(`payments/${paymentId}/allocate`, body)
    await reload()
    return updated
  }

  async function reverseAllocation(paymentId, allocId, reason) {
    const updated = await api(`payments/${paymentId}/allocations/${allocId}/reverse`, { reason })
    await reload()
    return updated
  }

  async function refundPayment(paymentId, amount, reason, cashSessionId) {
    const updated = await api(`payments/${paymentId}/refund`, { amount, reason, cash_session_id: cashSessionId })
    await reload()
    return updated
  }

  async function issueInternalDoc(orderId, recipient) {
    const updated = await api(`orders/${orderId}/internal-document`, { recipient })
    await reload()
    return updated
  }

  async function voidInternalDoc(orderId, docId, reason) {
    const updated = await api(`orders/${orderId}/internal-document/${docId}/void`, { reason })
    await reload()
    return updated
  }

  async function registerInvoice(orderId, body) {
    const updated = await api(`orders/${orderId}/sales-invoice`, body)
    await reload()
    return updated
  }

  async function voidInvoice(orderId, invId, reason) {
    const updated = await api(`orders/${orderId}/sales-invoice/${invId}/void`, { reason })
    await reload()
    return updated
  }

  async function transferCash(body) {
    const receipt = body.change_left !== undefined
      ? await api(`cash-sessions/${body.session_id}/pool`, body)
      : await api("cash-sessions/transfer", body)
    await reload()
    return receipt
  }

  async function saveCashRegister(body) {
    const registers = await api("cash-sessions/registers", body)
    await reload()
    return registers
  }

  async function openCashSession(body) {
    const created = await api("cash-sessions/open", body)
    await reload()
    return created
  }

  async function addCashMovement(sessionId, body) {
    const updated = await api(`cash-sessions/${sessionId}/movements`, body)
    await reload()
    return updated
  }

  async function closeCashSession(sessionId, body) {
    const updated = await api(`cash-sessions/${sessionId}/close`, body)
    await reload()
    return updated
  }

  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
        <span>{error}</span>
        <button type="button" className="secondary" onClick={() => { setError(""); setRefresh(n => n + 1) }}>
          Reintentar
        </button>
      </div>
    )
  }
  if (!data) return <LoadingState layout="billing">Cargando facturación…</LoadingState>

  return (
    <>
    {stale && <p role="status" className="mb-2 text-sm text-amber-800">Caja sin sincronizar. Reintentando…</p>}
    <BillingPage
      account={account}
      orders={data.orders}
      payments={data.payments}
      clients={data.clients}
      items={data.items}
      cashSessions={data.cashSessions}
      cashRegisters={data.cashRegisters}
      onSaveCashRegister={saveCashRegister}
      onTransferCash={transferCash}
      onReloadCash={reload}
      onOpenCash={openCashSession}
      onAddCashMovement={addCashMovement}
      onCloseCash={closeCashSession}
      onCreateCounterSale={createCounterSale}
      onAddLine={addLine}
      onDeleteLine={deleteLine}
      onImportEstimate={importEstimate}
      onCloseOrder={closeOrder}
      onCheckoutOrder={checkoutOrder}
      onVoidOrder={voidOrder}
      onCreatePayment={createPayment}
      onAllocatePayment={allocatePayment}
      onReverseAllocation={reverseAllocation}
      onRefundPayment={refundPayment}
      onIssueInternalDoc={issueInternalDoc}
      onVoidInternalDoc={voidInternalDoc}
      onRegisterInvoice={registerInvoice}
      onVoidInvoice={voidInvoice}
    />
    </>
  )
}
