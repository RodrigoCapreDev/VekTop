import DirectoryFilters from "../components/DirectoryFilters"
import ClientFields from "../components/ClientFields"
import PaginationBar from "../components/PaginationBar"
import React, { useEffect, useId, useRef, useState } from "react"
import { Link, useOutletContext } from "react-router-dom"
import { ArrowRight, Check, MessageCircle, Plus, User, X } from "lucide-react"

export function ClientForm({ client = {}, close, submit }) {
  const ref = useRef(null)
  const idPrefix = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])

  async function save(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setError("")
    try {
      await submit({ ...client, ...values })
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="panel m-auto w-[min(94vw,480px)] backdrop:bg-slate-900/35">
      <form className="grid gap-4 text-sm" onSubmit={save}>
        <div className="flex items-center justify-between">
          <h2 id={idPrefix + "-title"} className="text-xl font-semibold">
            Editar cliente
          </h2>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>
        <ClientFields client={client}/>
        <p className="text-xs text-slate-600">
          Un cliente puede registrarse sin mascotas (por ejemplo, para compras de farmacia o alimento) y asociar mascotas después.
        </p>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={busy} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Guardando…" : "Guardar cliente"}
          </button>
        </div>
      </form>
    </dialog>
  )
}

const groups = [
  ["has_pets", "Mascotas", { "": "Todos", "1": "Con mascotas", "0": "Sin mascotas" }, "single"],
  ["has_email", "Correo", { "": "Todos", "1": "Con correo", "0": "Sin correo" }, "single"],
]

export default function ClientsPage({
  clients,
  patients = [],
  totalCount = clients.length,
  page = 1,
  totalPages = 1,
  pageSize = 50,
  loading = false,
  error = "",
  search = "",
  onSearchChange,
  filters = {},
  onFiltersChange,
  onPageChange,
}) {
  const { toggle } = useOutletContext()

  const petsByOwner = new Map()
  for (const pet of patients) {
    const list = petsByOwner.get(pet.owner_id) || []
    list.push(pet)
    petsByOwner.set(pet.owner_id, list)
  }

  const countLabel = totalCount === 1
    ? "1 cliente"
    : `${Number(totalCount || 0).toLocaleString("es-AR")} clientes`

  return <>
    <div className="flex flex-wrap items-center gap-3">
      {toggle}
      <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
      <span className="text-sm text-slate-600 tabular-nums">
        {countLabel}
      </span>
    </div>

    <DirectoryFilters groups={groups} filters={filters} onChange={onFiltersChange}
      search={search} onSearchChange={onSearchChange}
      placeholder="Buscar por nombre, teléfono, DNI o mascota…"
      label="Buscar cliente">
      <Link className="primary ml-auto" to="/clientes/nuevo">
        <Plus size={16}/>Nuevo cliente
      </Link>
    </DirectoryFilters>

    {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}

    <div className={"shrink-0 overflow-hidden rounded-xl border text-sm transition-opacity " + (loading ? "opacity-60" : "")}>
      <div className="hidden rounded-t-lg bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 xl:grid xl:grid-cols-[1.4fr_1.1fr_0.9fr_1.5fr_0.7fr]">
        {["Cliente", "Contacto", "DNI / CUIT", "Mascotas", "Ficha"].map(s => <span key={s}>{s}</span>)}
      </div>
      {clients.map(c => {
        const clientPets = Array.isArray(c.pets) ? c.pets : (petsByOwner.get(c.id) || [])
        return (
          <article key={c.id} className="profile-cell grid items-center gap-y-3 border-t p-4 sm:grid-cols-2 xl:grid-cols-[1.4fr_1.1fr_0.9fr_1.5fr_0.7fr]">
            <div className="flex min-w-0 items-center gap-2.5 pr-2">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-teal-50 text-teal-700">
                <User size={17}/>
              </span>
              <div className="min-w-0">
                <h2 className="truncate font-semibold text-slate-900">{c.full_name}</h2>
                {c.email && <p className="truncate text-xs text-slate-600">{c.email}</p>}
              </div>
            </div>
            <div>
              {c.phone ? (
                <a href={"https://wa.me/" + c.phone.replace(/\D/g, "")} target="_blank" rel="noreferrer"
                  className="profile-extra inline-flex items-center gap-1.5 text-teal-700 hover:underline">
                  <MessageCircle size={14}/>{c.phone}
                </a>
              ) : <span className="text-slate-500">Sin teléfono</span>}
            </div>
            <span className="text-slate-700">{c.document || "—"}</span>
            <div className="flex flex-wrap items-center gap-1.5 pr-2">
              {clientPets.length ? clientPets.map(p => (
                <Link key={p.id} to={"/pacientes/" + p.id}
                  className="profile-extra rounded-full border bg-white px-2.5 py-0.5 text-xs font-medium text-teal-800 hover:border-teal-500">
                  {p.name} ({p.species})
                </Link>
              )) : (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                  Sin mascotas · Mostrador
                </span>
              )}
            </div>
            <Link to={"/clientes/" + c.id} aria-label={"Ver ficha de " + c.full_name} className="profile-link flex items-center gap-1 font-medium text-teal-700">
              Ver ficha <ArrowRight size={15}/>
            </Link>
          </article>
        )
      })}
      {!clients.length && <p className="p-6 text-center text-slate-600">No encontramos clientes con esos datos.</p>}
    </div>

    <PaginationBar
      page={page}
      totalPages={totalPages}
      totalCount={totalCount}
      pageSize={pageSize}
      loading={loading}
      onPageChange={onPageChange}
    />
  </>
}
