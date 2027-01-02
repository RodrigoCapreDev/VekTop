import React, { useState } from "react"
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom"
import {
  ArrowLeft, ArrowRight, Cat, ChevronDown, Dog, IdCard, Mail, MessageCircle,
  Pencil, Plus, Receipt, ShoppingBag, TriangleAlert, User, Wallet,
} from "lucide-react"
import { ClientForm } from "./ClientsPage"
import { isCatSpecies } from "../data/remoteSearch"
import { shortDate } from "../data/patients"
import CounterSaleModal from "../components/billing/CounterSaleModal"
import OrderModal from "../components/billing/OrderModal"
import {
  ars, formatDateTime, orderKindLabels, orderStatusStyles, paymentStatusStyles, orderSections, ordersForSection,
} from "../data/billing"

export default function ClientPage({
  account,
  canBill,
  clients,
  patients,
  orders = [],
  payments = [],
  items = [],
  billingActions,
  saveClient,
  archiveClient,
}) {
  const { id } = useParams()
  const { toggle } = useOutletContext()
  const navigate = useNavigate()
  const client = clients.find(c => c.id === id)

  const [editing, setEditing] = useState(false)
  const [creatingSale, setCreatingSale] = useState(false)
  const [selectedOrderId, setSelectedOrderId] = useState(null)
  const [showDeceased, setShowDeceased] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  if (!client) {
    return (
      <div className="mx-auto w-full max-w-5xl shrink-0">
        <div className="mb-4 flex items-center gap-3 text-sm text-slate-600">
          {toggle}
          <Link className="flex items-center gap-2 hover:text-teal-700" to="/clientes">
            <ArrowLeft size={16}/>Volver a Clientes
          </Link>
        </div>
        <p>Cliente no encontrado.</p>
      </div>
    )
  }

  const clientPets = patients.filter(p => p.owner_id === client.id)
  const activePets = clientPets.filter(p => !p.deceased_on)
  const deceasedPets = clientPets.filter(p => Boolean(p.deceased_on))
  const deceasedVisible = showDeceased || (!activePets.length && deceasedPets.length > 0)
  const salesTotal = orders
    .filter(o => o.status === "closed")
    .reduce((sum, o) => sum + Number(o.total), 0)
  const pendingBalance = orders
    .filter(o => o.status !== "void")
    .reduce((sum, o) => sum + Number(o.balance), 0)
  const availableCredit = payments.reduce((sum, p) => sum + Number(p.available_amount), 0)
  const selectedOrder = selectedOrderId ? orders.find(o => o.id === selectedOrderId) : null

  async function handleArchive() {
    if (!window.confirm(`¿Archivar al cliente ${client.full_name}?`)) return
    setBusy(true)
    setError("")
    try {
      await archiveClient(client.id)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="w-full shrink-0 space-y-6">
      <div className="flex items-center gap-3 text-sm text-slate-600">
        {toggle}
        <Link className="flex items-center gap-2 hover:text-teal-700" to="/clientes">
          <ArrowLeft size={16}/>Volver a Clientes
        </Link>
        <span className="truncate">/ {client.full_name}</span>
      </div>

      {/* Carnet del cliente */}
      <header className="shrink-0 overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-slate-800 to-teal-800 px-5 py-2.5 text-xs text-teal-50">
          <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-wider">
            <IdCard size={15}/>Ficha de cliente
          </span>
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-medium text-white">
            {activePets.length === 0
              ? (deceasedPets.length ? "Sin mascotas activas" : "Sin mascotas · Mostrador")
              : activePets.length === 1
                ? "1 mascota"
                : `${activePets.length} mascotas`}
          </span>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="grid size-16 shrink-0 place-items-center rounded-2xl border border-teal-100 bg-teal-50 text-teal-800">
              <User size={28}/>
            </div>
            <div className="min-w-0 flex-1 basis-56">
              <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                {client.full_name}
              </h1>
              <p className="mt-0.5 text-sm text-slate-600">
                {client.document ? `DNI / CUIT: ${client.document}` : "Sin documento registrado"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="secondary" onClick={() => setEditing(true)}>
                <Pencil size={15}/>Editar
              </button>
              {canBill && (
                <button type="button" className="secondary" onClick={() => setCreatingSale(true)}>
                  <ShoppingBag size={15}/>Venta mostrador
                </button>
              )}
              <button type="button" className="primary" onClick={() => navigate("/pacientes/nuevo?cliente=" + client.id)}>
                <Plus size={16}/>Agregar mascota
              </button>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3 border-t pt-4 text-sm">
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Teléfono</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {client.phone ? (
                  <a href={"https://wa.me/" + client.phone.replace(/\D/g, "")} target="_blank" rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-teal-700 hover:underline">
                    <MessageCircle size={14}/>{client.phone}
                  </a>
                ) : "Sin dato"}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Correo electrónico</dt>
              <dd className="mt-0.5 break-all font-semibold text-slate-900">
                {client.email ? (
                  <a href={"mailto:" + client.email} className="inline-flex items-center gap-1.5 text-teal-700 hover:underline">
                    <Mail size={14}/>{client.email}
                  </a>
                ) : "Sin dato"}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">DNI / CUIT</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">{client.document || "Sin dato"}</dd>
            </div>
          </dl>
        </div>
      </header>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">{error}</p>}

      {/* Mascotas asociadas */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Mascotas asociadas</h2>
          <button type="button" disabled={busy} className="secondary text-xs text-red-700"
            onClick={handleArchive}>Archivar cliente</button>
        </div>

        {!activePets.length ? (
          <div className="rounded-xl border bg-slate-50 p-6 text-center text-sm text-slate-600">
            <p className="font-medium text-slate-800">
              {deceasedPets.length
                ? "Este cliente no tiene mascotas activas actualmente."
                : "Este cliente todavía no tiene mascotas registradas."}
            </p>
            {!deceasedPets.length && (
              <p className="mt-1 text-xs text-slate-600">
                Puede operar para compras de mostrador o farmacia, o podés vincularle su primera mascota cuando lo necesites.
              </p>
            )}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {activePets.map(p => {
              const Icon = isCatSpecies(p.species) ? Cat : Dog
              return (
                <Link key={p.id} to={"/pacientes/" + p.id}
                  className="flex items-center gap-3.5 rounded-xl border bg-white p-4 transition hover:border-teal-300 hover:bg-teal-50/40">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
                    <Icon size={22}/>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-semibold text-slate-900">{p.name}</h3>
                      <span className="text-xs text-slate-500">{p.record_number}</span>
                    </div>
                    <p className="truncate text-xs text-slate-600">
                      {[p.species, p.breed].filter(Boolean).join(" · ")}
                    </p>
                    {p.alert && (
                      <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-900">
                        <TriangleAlert size={11}/>{p.alert}
                      </p>
                    )}
                  </div>
                  <ArrowRight size={16} className="shrink-0 text-teal-700"/>
                </Link>
              )
            })}
          </div>
        )}

        {!!deceasedPets.length && (
          <div className="space-y-3 pt-1">
            {activePets.length > 0 ? (
              <button type="button" onClick={() => setShowDeceased(v => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-teal-800">
                <ChevronDown size={14} className={deceasedVisible ? "rotate-180 transition-transform" : "transition-transform"}/>
                {deceasedVisible
                  ? `Ocultar fallecidos (${deceasedPets.length})`
                  : `Ver mascotas fallecidas (${deceasedPets.length})`}
              </button>
            ) : (
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Mascotas fallecidas ({deceasedPets.length})
              </h3>
            )}

            {deceasedVisible && (
              <div className="grid gap-3 sm:grid-cols-2">
                {deceasedPets.map(p => {
                  const Icon = isCatSpecies(p.species) ? Cat : Dog
                  return (
                    <Link key={p.id} to={"/pacientes/" + p.id}
                      className="flex items-center gap-3.5 rounded-xl border bg-slate-50/70 p-4 transition hover:border-slate-300 hover:bg-slate-50">
                      <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-slate-200/70 text-slate-600">
                        <Icon size={22}/>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-semibold text-slate-800">{p.name}</h3>
                          <span className="text-xs text-slate-500">{p.record_number}</span>
                          <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            Fallecido · {shortDate(p.deceased_on)}
                          </span>
                        </div>
                        <p className="truncate text-xs text-slate-600">
                          {[p.species, p.breed].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <ArrowRight size={16} className="shrink-0 text-slate-500"/>
                    </Link>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Cuenta corriente, comandas y compras */}
      <section className="space-y-4 border-t pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt size={18} className="text-teal-700"/>
            <h2 className="text-lg font-semibold text-slate-900">Facturación y cuenta corriente</h2>
          </div>
          {canBill && (
            <div className="flex flex-wrap gap-2">
              <Link to="/caja?vista=closed" className="secondary text-xs">Ir a Facturación</Link>
              <button type="button" className="primary text-xs" onClick={() => setCreatingSale(true)}>
                <ShoppingBag size={14}/>Nueva venta mostrador
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total ventas</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{ars(salesTotal)}</p>
          </div>
          <div className={`rounded-xl border p-3.5 ${pendingBalance > 0 ? "border-amber-200 bg-amber-50/70" : "bg-white"}`}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Saldo pendiente</p>
            <p className={`mt-1 text-lg font-semibold tabular-nums ${pendingBalance > 0 ? "text-amber-900" : "text-emerald-800"}`}>
              {ars(pendingBalance)}
            </p>
          </div>
          <div className="rounded-xl border bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Señas / saldo a favor</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-sky-900">{ars(availableCredit)}</p>
          </div>
        </div>

        {!orders.length ? (
          <p className="rounded-xl border bg-slate-50 p-6 text-center text-sm text-slate-600">
            Este cliente todavía no tiene comandas ni ventas registradas.
          </p>
        ) : (
          Object.entries(orderSections).map(([status, title]) => {
            const rows = ordersForSection(orders, status)
            if (!rows.length) return null
            return <section key={status} className="space-y-2">
              <h3 className="text-sm font-semibold">{title} ({rows.length})</h3>
              <div className="divide-y rounded-xl border bg-white text-sm">
                {rows.map(o => {
                  const [kLabel, kBadge] = orderKindLabels[o.kind] || [o.kind, "bg-slate-100"]
                  const [sLabel, sBadge] = orderStatusStyles[o.status] || [o.status, "bg-slate-100"]
                  const [pLabel, pBadge] = paymentStatusStyles[o.payment_status] || [o.payment_status, "bg-slate-100"]
                  return (
                    <div key={o.id} className={"flex flex-wrap items-center justify-between gap-3 p-4" + (o.pet_id ? " profile-cell" : "")}>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={"rounded-full px-2 py-0.5 text-xs font-semibold " + kBadge}>{kLabel}</span>
                          {status === "open" && <span className={"rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium " + sBadge}>{sLabel}</span>}
                          {(status !== "open" || o.payment_status !== "unpaid") && (
                            <span className={"rounded-full px-2 py-0.5 text-[11px] font-medium " + pBadge}>{pLabel}</span>
                          )}
                          <span className="text-xs text-slate-500">{formatDateTime(o.closed_at || o.created_at)}</span>
                        </div>
                        <p className="truncate text-xs text-slate-700">
                          {o.pet_name && <Link to={"/pacientes/" + o.pet_id} className="profile-link mr-1.5 font-semibold text-teal-800 hover:underline">{o.pet_name} ·</Link>}
                          {o.lines.length
                            ? o.lines.map(l => `${Number(l.quantity)}× ${l.description}`).join(" · ")
                            : "Sin consumos cargados"}
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="font-semibold tabular-nums text-slate-900">{ars(o.total)}</p>
                          {Number(o.balance) > 0 && o.status !== "void" && (
                            <p className="text-xs font-medium tabular-nums text-amber-800">Saldo: {ars(o.balance)}</p>
                          )}
                        </div>
                        <button type="button" className={"profile-extra py-1 text-xs " + (status === "open" ? "primary" : "secondary")}
                          onClick={() => setSelectedOrderId(o.id)}>
                          {status === "open" ? "Facturar" : status === "closed" ? "Ver venta" : "Ver detalle"}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          })
        )}

        {!!payments.length && (
          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Wallet size={13} className="text-teal-700"/>Últimos pagos y señas ({payments.length})
            </h3>
            <div className="divide-y rounded-xl border bg-white text-xs">
              {payments.slice(0, 6).map(p => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <div>
                    <span className={`mr-2 rounded-full px-2 py-0.5 font-medium ${
                      p.kind === "deposit" ? "bg-sky-100 text-sky-900" : "bg-teal-50 text-teal-800"
                    }`}>
                      {p.kind === "deposit" ? "Seña" : "Cobro"}
                    </span>
                    <span className="font-semibold text-slate-900">{p.method}</span>
                    {p.reference && <span className="ml-1.5 text-slate-500">Ref: {p.reference}</span>}
                    <span className="ml-2 text-slate-500">{formatDateTime(p.paid_at)}</span>
                  </div>
                  <div className="text-right">
                    <strong className="tabular-nums text-slate-900">{ars(p.amount)}</strong>
                    {Number(p.available_amount) > 0 && (
                      <span className="ml-2 text-teal-700">(disp. {ars(p.available_amount)})</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {editing && (
        <ClientForm client={client} close={() => setEditing(false)} submit={saveClient}/>
      )}
      {creatingSale && (
        <CounterSaleModal
          clients={clients}
          items={items}
          lockedClient={client}
          close={() => setCreatingSale(false)}
          onSubmit={async body => {
            const created = await billingActions.onCreateCounterSale(body)
            setSelectedOrderId(created.id)
          }}
        />
      )}
      {selectedOrder && (
        <OrderModal
          order={selectedOrder}
          account={account}
          items={items}
          clientCredits={payments}
          {...billingActions}
          close={() => setSelectedOrderId(null)}
        />
      )}
    </div>
  )
}
