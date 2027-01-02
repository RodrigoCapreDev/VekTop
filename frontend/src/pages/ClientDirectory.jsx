import LoadingState from "../components/LoadingState"
import NewClientPage from "./NewClientPage"
import React, { useEffect, useRef, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { authenticatedRequest as api } from "../useSession"
import ClientsPage from "./ClientsPage"
import ClientPage from "./ClientPage"

const PAGE_SIZE = 50

function ClientsListView() {
  const [search, setSearch] = useState("")
  const [debounced, setDebounced] = useState("")
  const [petFilter, setPetFilter] = useState("all")
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [fetching, setFetching] = useState(true)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const seq = useRef(0)

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim())
      setPage(1)
    }, 200)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const callId = ++seq.current
    setFetching(true)
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(PAGE_SIZE),
      include_pets: "1",
    })
    if (debounced) params.set("q", debounced)
    if (petFilter === "with") params.set("has_pets", "1")
    else if (petFilter === "without") params.set("has_pets", "0")

    api("clients?" + params)
      .then(res => {
        if (callId !== seq.current) return
        setData({
          clients: res.results,
          totalCount: res.count,
          page: res.page,
          totalPages: res.total_pages,
          pageSize: res.page_size,
        })
        setError("")
      })
      .catch(err => {
        if (callId === seq.current) setError(err.message)
      })
      .finally(() => {
        if (callId === seq.current) setFetching(false)
      })
  }, [page, debounced, petFilter, retry])

  if (error && !data) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
        <span>{error}</span>
        <button type="button" className="secondary" onClick={() => { setError(""); setRetry(n => n + 1) }}>
          Reintentar
        </button>
      </div>
    )
  }
  if (!data) return <LoadingState layout="list">Cargando clientes…</LoadingState>

  return (
    <ClientsPage
      clients={data.clients}
      totalCount={data.totalCount}
      page={data.page}
      totalPages={data.totalPages}
      pageSize={data.pageSize}
      loading={fetching}
      error={error}
      search={search}
      onSearchChange={setSearch}
      petFilter={petFilter}
      onPetFilterChange={next => { setPetFilter(next); setPage(1) }}
      onPageChange={setPage}
    />
  )
}

function ClientDetailView({ id, account }) {
  const navigate = useNavigate()
  const canBill = account?.role === "admin" || account?.role === "receptionist"
  const [data, setData] = useState(null)
  const [billing, setBilling] = useState({ orders: [], payments: [], items: [] })
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [billingTick, setBillingTick] = useState(0)

  useEffect(() => {
    let active = true
    setData(null)
    setError("")
    Promise.all([
      api("clients/" + id),
      api("patients?owner_id=" + id + "&include_deceased=1&limit=100"),
    ])
      .then(([client, patients]) => {
        if (active) setData({ client, patients })
      })
      .catch(err => {
        if (active) setError(err.message)
      })
    return () => { active = false }
  }, [id, retry])

  useEffect(() => {
    if (!data) return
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
    const saved = await api("clients/" + values.id, body, "PATCH")
    setData(current => current ? { ...current, client: saved } : current)
    return saved
  }

  async function archiveClient(clientId) {
    await api("clients/" + clientId, undefined, "DELETE")
    navigate("/clientes", { replace: true })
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
    onCheckoutOrder: async (orderId, body) => {
      const updated = await api(`orders/${orderId}/checkout`, body)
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

  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
        <span>{error}</span>
        <button type="button" className="secondary" onClick={() => { setError(""); setRetry(n => n + 1) }}>
          Reintentar
        </button>
      </div>
    )
  }
  if (!data) return <LoadingState layout="detail">Cargando cliente…</LoadingState>

  return (
    <ClientPage
      account={account}
      canBill={canBill}
      clients={[data.client]}
      patients={data.patients}
      orders={billing.orders}
      payments={billing.payments}
      items={billing.items}
      billingActions={billingActions}
      saveClient={saveClient}
      archiveClient={archiveClient}
    />
  )
}

export default function ClientDirectory({ account }) {
  const { id } = useParams()

  async function createClient(values) {
    const body = {
      full_name: values.full_name.trim(),
      phone: values.phone.trim(),
      email: (values.email || "").trim(),
      document: (values.document || "").trim(),
    }
    return api("clients", body)
  }

  if (id === "nuevo") return <NewClientPage saveClient={createClient}/>
  if (id) return <ClientDetailView key={id} id={id} account={account}/>
  return <ClientsListView/>
}
