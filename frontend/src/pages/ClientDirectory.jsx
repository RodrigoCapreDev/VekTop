import React, { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { authenticatedRequest as api } from "../useSession"
import ClientsPage from "./ClientsPage"
import ClientPage from "./ClientPage"

const byName = (a, b) => a.full_name.localeCompare(b.full_name, "es")

export default function ClientDirectory({ account }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [billing, setBilling] = useState({ orders: [], payments: [], items: [] })
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [billingTick, setBillingTick] = useState(0)

  const canBill = account?.role === "admin" || account?.role === "receptionist"

  useEffect(() => {
    let active = true
    Promise.all([api("clients"), api("patients")]).then(([clients, patients]) => {
      if (active) setData({ clients, patients })
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    if (!id || !data) {
      setBilling({ orders: [], payments: [], items: [] })
      return
    }
    let active = true
    Promise.all([
      api("orders?owner_id=" + id),
      api("payments?owner_id=" + id),
      api("items"),
    ]).then(([orders, payments, items]) => {
      if (active) setBilling({ orders, payments, items })
    }).catch(() => {
      if (active) setBilling({ orders: [], payments: [], items: [] })
    })
    return () => { active = false }
  }, [id, data, billingTick])

  const refreshBilling = () => setBillingTick(n => n + 1)

  async function saveClient(values) {
    const body = {
      full_name: values.full_name.trim(),
      phone: values.phone.trim(),
      email: (values.email || "").trim(),
      document: (values.document || "").trim(),
    }
    const saved = values.id
      ? await api("clients/" + values.id, body, "PATCH")
      : await api("clients", body)
    setData(current => ({
      ...current,
      clients: [...current.clients.filter(c => c.id !== saved.id), saved].sort(byName),
    }))
    return saved
  }

  async function archiveClient(clientId) {
    await api("clients/" + clientId, undefined, "DELETE")
    setData(current => ({
      ...current,
      clients: current.clients.filter(c => c.id !== clientId),
    }))
    navigate("/clientes", { replace: true })
  }

  async function addPetForClient(clientId, values) {
    const body = {
      name: values.pet,
      species: values.species,
      breed: values.breed,
      birth_date: values.birth || null,
      reference_weight_kg: values.weight || null,
      alert: values.alert,
      sex: { Macho: "male", Hembra: "female" }[values.sex] || "unknown",
      neutered: values.neutered ? values.neutered === "Sí" : null,
      owner_id: clientId,
    }
    const saved = await api("patients", body)
    setData(current => ({
      clients: current.clients.map(c => c.id === clientId
        ? { ...c, pets_count: (c.pets_count || 0) + 1 }
        : c),
      patients: [...current.patients, saved].sort((a, b) => a.name.localeCompare(b.name, "es")),
    }))
    return saved
  }

  const billingActions = {
    onCreateCounterSale: async body => {
      const created = await api("orders", body)
      refreshBilling()
      return created
    },
    onAddLine: async (orderId, body) => {
      const updated = await api(`orders/${orderId}/lines`, body)
      refreshBilling()
      return updated
    },
    onDeleteLine: async (orderId, lineId) => {
      const updated = await api(`orders/${orderId}/lines/${lineId}`, undefined, "DELETE")
      refreshBilling()
      return updated
    },
    onImportEstimate: async orderId => {
      const updated = await api(`orders/${orderId}/import-estimate`, {})
      refreshBilling()
      return updated
    },
    onCloseOrder: async (orderId, reason) => {
      const updated = await api(`orders/${orderId}/close`, { reason })
      refreshBilling()
      return updated
    },
    onVoidOrder: async (orderId, reason) => {
      const updated = await api(`orders/${orderId}/void`, { reason })
      refreshBilling()
      return updated
    },
    onCreatePayment: async body => {
      const created = await api("payments", body)
      refreshBilling()
      return created
    },
    onAllocatePayment: async (paymentId, orderId, amount = null) => {
      const body = amount !== null ? { order_id: orderId, amount } : { order_id: orderId }
      const updated = await api(`payments/${paymentId}/allocate`, body)
      refreshBilling()
      return updated
    },
    onReverseAllocation: async (paymentId, allocId, reason) => {
      const updated = await api(`payments/${paymentId}/allocations/${allocId}/reverse`, { reason })
      refreshBilling()
      return updated
    },
    onIssueInternalDoc: async (orderId, recipient) => {
      const updated = await api(`orders/${orderId}/internal-document`, { recipient })
      refreshBilling()
      return updated
    },
    onVoidInternalDoc: async (orderId, docId, reason) => {
      const updated = await api(`orders/${orderId}/internal-document/${docId}/void`, { reason })
      refreshBilling()
      return updated
    },
    onRegisterInvoice: async (orderId, body) => {
      const updated = await api(`orders/${orderId}/sales-invoice`, body)
      refreshBilling()
      return updated
    },
    onVoidInvoice: async (orderId, invId, reason) => {
      const updated = await api(`orders/${orderId}/sales-invoice/${invId}/void`, { reason })
      refreshBilling()
      return updated
    },
  }

  if (error) return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
      <span>{error}</span>
      <button type="button" className="secondary" onClick={() => {
        setError("")
        setRetry(n => n + 1)
      }}>Reintentar</button>
    </div>
  )
  if (!data) return <p role="status" className="text-sm text-slate-600">Cargando clientes…</p>

  return id
    ? <ClientPage
        account={account}
        canBill={canBill}
        clients={data.clients}
        patients={data.patients}
        orders={billing.orders}
        payments={billing.payments}
        items={billing.items}
        billingActions={billingActions}
        saveClient={saveClient}
        archiveClient={archiveClient}
        addPetForClient={addPetForClient}
      />
    : <ClientsPage
        clients={data.clients}
        patients={data.patients}
        saveClient={saveClient}
      />
}
