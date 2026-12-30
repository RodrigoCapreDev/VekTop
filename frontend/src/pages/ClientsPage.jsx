import React, { useEffect, useId, useRef, useState } from "react"
import { Link, useNavigate, useOutletContext } from "react-router-dom"
import { ArrowRight, Check, MessageCircle, Plus, Search, User, X } from "lucide-react"

const normalize = value => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s()+-]/g, "")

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
            {client.id ? "Editar cliente" : "Nuevo cliente"}
          </h2>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>
        <div>
          <label htmlFor={idPrefix + "-name"} className="block font-medium">Nombre y apellido / Razón social</label>
          <input id={idPrefix + "-name"} className="field" name="full_name" required maxLength={180}
            pattern=".*\S.*" defaultValue={client.full_name || ""}/>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={idPrefix + "-phone"} className="block font-medium">Teléfono</label>
            <input id={idPrefix + "-phone"} className="field" name="phone" type="tel" required maxLength={180}
              pattern=".*[0-9].*" defaultValue={client.phone || ""}/>
          </div>
          <div>
            <label htmlFor={idPrefix + "-doc"} className="block font-medium">DNI / CUIT</label>
            <input id={idPrefix + "-doc"} className="field" name="document" maxLength={180}
              defaultValue={client.document || ""} placeholder="Opcional"/>
          </div>
        </div>
        <div>
          <label htmlFor={idPrefix + "-email"} className="block font-medium">Correo electrónico</label>
          <input id={idPrefix + "-email"} className="field" name="email" type="email"
            defaultValue={client.email || ""} placeholder="Opcional"/>
        </div>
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

export default function ClientsPage({ clients, patients, saveClient }) {
  const { toggle } = useOutletContext()
  const navigate = useNavigate()
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("Todos")
  const [adding, setAdding] = useState(false)

  const petsByOwner = new Map()
  for (const pet of patients) {
    const list = petsByOwner.get(pet.owner_id) || []
    list.push(pet)
    petsByOwner.set(pet.owner_id, list)
  }

  const rows = clients.filter(c => {
    const count = c.pets_count ?? (petsByOwner.get(c.id)?.length || 0)
    if (filter === "Con mascotas" && count === 0) return false
    if (filter === "Sin mascotas" && count > 0) return false
    const petNames = (petsByOwner.get(c.id) || []).map(p => p.name)
    return [c.full_name, c.phone, c.email, c.document, ...petNames]
      .some(value => normalize(value || "").includes(normalize(search)))
  })

  async function create(values) {
    const saved = await saveClient(values)
    navigate("/clientes/" + saved.id)
  }

  return <>
    <div className="flex flex-wrap items-center gap-3">
      {toggle}
      <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
      <span className="text-sm text-slate-600">{clients.length} clientes registrados</span>
    </div>

    <div className="my-5 flex flex-wrap items-center gap-3">
      <label className="relative w-full max-w-md">
        <Search size={16} className="absolute left-3 top-3 text-slate-500"/>
        <input className="field mt-0 pl-9" type="search" placeholder="Buscar por nombre, teléfono, DNI o mascota"
          aria-label="Buscar cliente" value={search} onChange={e => setSearch(e.target.value)}/>
      </label>
      <div className="flex rounded-md bg-slate-100 p-1">
        {["Todos", "Con mascotas", "Sin mascotas"].map(label => (
          <button key={label} type="button" aria-pressed={filter === label}
            className="rounded px-3 py-1 text-sm aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
            onClick={() => setFilter(label)}>{label}</button>
        ))}
      </div>
      <button type="button" className="primary md:ml-auto" onClick={() => setAdding(true)}>
        <Plus size={16}/>Nuevo cliente
      </button>
    </div>

    <div className="rounded-lg border text-sm">
      <div className="hidden rounded-t-lg bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 xl:grid xl:grid-cols-[1.4fr_1.1fr_0.9fr_1.5fr_0.7fr]">
        {["Cliente", "Contacto", "DNI / CUIT", "Mascotas", "Ficha"].map(s => <span key={s}>{s}</span>)}
      </div>
      {rows.map(c => {
        const clientPets = petsByOwner.get(c.id) || []
        return (
          <article key={c.id} className="grid items-center gap-y-3 border-t p-4 hover:bg-slate-50 sm:grid-cols-2 xl:grid-cols-[1.4fr_1.1fr_0.9fr_1.5fr_0.7fr]">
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
                  className="inline-flex items-center gap-1.5 text-teal-700 hover:underline">
                  <MessageCircle size={14}/>{c.phone}
                </a>
              ) : <span className="text-slate-500">Sin teléfono</span>}
            </div>
            <span className="text-slate-700">{c.document || "—"}</span>
            <div className="flex flex-wrap items-center gap-1.5 pr-2">
              {clientPets.length ? clientPets.map(p => (
                <Link key={p.id} to={"/pacientes/" + p.id}
                  className="rounded-full border bg-white px-2.5 py-0.5 text-xs font-medium text-teal-800 hover:border-teal-300 hover:bg-teal-50">
                  {p.name} ({p.species})
                </Link>
              )) : (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                  Sin mascotas · Mostrador
                </span>
              )}
            </div>
            <Link to={"/clientes/" + c.id} className="flex items-center gap-1 font-medium text-teal-700">
              Ver ficha <ArrowRight size={15}/>
            </Link>
          </article>
        )
      })}
      {!rows.length && <p className="p-6 text-center text-slate-600">No encontramos clientes con esos datos.</p>}
    </div>

    {adding && <ClientForm close={() => setAdding(false)} submit={create}/>}
  </>
}
