import React, { useEffect, useState } from "react"
import { authenticatedRequest as api } from "../useSession"
import BillingPage from "./BillingPage"

export default function BillingDirectory({ account }) {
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
    ]).then(([orders, payments, clients, items]) => {
      if (active) setData({ orders, payments, clients, items })
    }).catch(err => {
      if (active) setError(err.message)
    })
    return () => { active = false }
  }, [refresh])

  async function reload() {
    const [orders, payments] = await Promise.all([api("orders"), api("payments")])
    setData(current => current ? { ...current, orders, payments } : current)
  }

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

  async function refundPayment(paymentId, amount, reason) {
    const updated = await api(`payments/${paymentId}/refund`, { amount, reason })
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
  if (!data) return <p role="status" className="text-sm text-slate-600">Cargando caja y comandas…</p>

  return (
    <BillingPage
      account={account}
      orders={data.orders}
      payments={data.payments}
      clients={data.clients}
      items={data.items}
      onCreateCounterSale={createCounterSale}
      onAddLine={addLine}
      onDeleteLine={deleteLine}
      onImportEstimate={importEstimate}
      onCloseOrder={closeOrder}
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
  )
}
