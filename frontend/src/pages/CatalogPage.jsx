import LoadingState from "../components/LoadingState"
import React, { useEffect, useId, useRef, useState } from "react"
import { useOutletContext } from "react-router-dom"
import { Check, Package, Pencil, Plus, Search, Trash2, X } from "lucide-react"
import { authenticatedRequest as api } from "../useSession"
import { ars, itemKindLabels } from "../data/billing"

const normalize = value =>
  (value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

function ItemFormDialog({ item = {}, close, submit }) {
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
      await submit({
        id: item.id,
        code: values.code.trim().toUpperCase(),
        name: values.name.trim(),
        kind: values.kind,
        unit: values.unit.trim(),
        current_price: values.current_price,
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
      className="panel m-auto w-[min(94vw,520px)] backdrop:bg-slate-900/35">
      <form className="grid gap-4 text-sm" onSubmit={save}>
        <div className="flex items-center justify-between">
          <h1 id={idPrefix + "-title"} className="text-xl font-semibold">
            {item.id ? "Editar ítem del catálogo" : "Nuevo ítem del catálogo"}
          </h1>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={idPrefix + "-code"} className="block font-medium">Código</label>
            <input id={idPrefix + "-code"} name="code" required autoFocus maxLength={60}
              pattern=".*\S.*" defaultValue={item.code || ""} placeholder="MED-PIP"
              className="field font-mono uppercase"/>
          </div>
          <div>
            <label htmlFor={idPrefix + "-kind"} className="block font-medium">Tipo</label>
            <select id={idPrefix + "-kind"} name="kind" className="field" defaultValue={item.kind || "product"}>
              <option value="service">Servicio (consulta, cirugía, estudio)</option>
              <option value="supply">Insumo (vacuna, anestesia, descartable)</option>
              <option value="product">Producto (farmacia, alimento, accesorio)</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor={idPrefix + "-name"} className="block font-medium">Descripción</label>
          <input id={idPrefix + "-name"} name="name" required maxLength={180} pattern=".*\S.*"
            defaultValue={item.name || ""} placeholder="Ej. Pipeta antiparasitaria externa"
            className="field"/>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={idPrefix + "-unit"} className="block font-medium">Unidad</label>
            <input id={idPrefix + "-unit"} name="unit" required maxLength={60} pattern=".*\S.*"
              defaultValue={item.unit || "unidad"} placeholder="unidad, dosis, consulta, bolsa"
              className="field"/>
          </div>
          <div>
            <label htmlFor={idPrefix + "-price"} className="block font-medium">Precio vigente (ARS)</label>
            <input id={idPrefix + "-price"} name="current_price" type="number" step="0.01" min="0" required
              defaultValue={item.current_price ?? ""} placeholder="14500"
              className="field tabular-nums"/>
          </div>
        </div>

        <p className="text-xs text-slate-600">
          Modificar el precio solo impacta en nuevas ventas y presupuestos; las comandas y comprobantes anteriores conservan su importe histórico.
        </p>

        {error && <p role="alert" className="text-red-700">{error}</p>}

        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          <button type="submit" disabled={busy} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Guardando…" : "Guardar ítem"}
          </button>
        </div>
      </form>
    </dialog>
  )
}

export default function CatalogPage({ account }) {
  const { toggle } = useOutletContext()
  const isAdmin = account?.role === "admin"

  const [items, setItems] = useState(null)
  const [error, setError] = useState("")
  const [actionError, setActionError] = useState("")
  const [retry, setRetry] = useState(0)
  const [search, setSearch] = useState("")
  const [kindFilter, setKindFilter] = useState("all")
  const [editing, setEditing] = useState(null)

  useEffect(() => {
    let active = true
    api("items").then(rows => {
      if (active) setItems(rows)
    }).catch(err => {
      if (active) setError(err.message)
    })
    return () => { active = false }
  }, [retry])

  async function saveItem(values) {
    const body = {
      code: values.code,
      name: values.name,
      kind: values.kind,
      unit: values.unit,
      current_price: values.current_price,
    }
    const saved = values.id
      ? await api("items/" + values.id, body, "PATCH")
      : await api("items", body)
    setItems(current =>
      [...current.filter(i => i.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name, "es"))
    )
    return saved
  }

  async function archiveItem(item) {
    if (!window.confirm(`¿Archivar "${item.name}" (${item.code}) del catálogo? Las comandas históricas lo conservarán.`)) return
    setActionError("")
    try {
      await api("items/" + item.id, undefined, "DELETE")
      setItems(current => current.filter(i => i.id !== item.id))
    } catch (err) {
      setActionError(err.message)
    }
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
  if (!items) return <LoadingState layout="list">Cargando catálogo…</LoadingState>

  const filtered = items.filter(it => {
    if (kindFilter !== "all" && it.kind !== kindFilter) return false
    const q = normalize(search)
    if (!q) return true
    return [it.code, it.name, it.unit].some(v => normalize(v).includes(q))
  })

  const counts = {
    all: items.length,
    service: items.filter(i => i.kind === "service").length,
    supply: items.filter(i => i.kind === "supply").length,
    product: items.filter(i => i.kind === "product").length,
  }

  return (
    <div className="mx-auto w-full max-w-6xl shrink-0 pb-6">
      <div className="flex flex-wrap items-center gap-3">
        {toggle}
        <h1 className="text-2xl font-semibold tracking-tight">Catálogo</h1>
        <span className="text-sm text-slate-600">{items.length} ítems activos (ARS)</span>
        {isAdmin && (
          <button type="button" className="primary ml-auto" onClick={() => setEditing({})}>
            <Plus size={16}/>Nuevo ítem
          </button>
        )}
      </div>

      {!isAdmin && (
        <p className="mt-3 rounded-lg border bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          Vista de consulta. Solo administración puede crear, editar precios o archivar ítems del catálogo.
        </p>
      )}

      <div className="my-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Total catálogo", counts.all, "bg-teal-700"],
          ["Servicios", counts.service, "bg-emerald-500"],
          ["Insumos", counts.supply, "bg-sky-500"],
          ["Productos", counts.product, "bg-amber-400"],
        ].map(([label, value, dot]) => (
          <div key={label} className="flex items-center gap-2 rounded-xl border bg-white px-3.5 py-2.5 text-xs text-slate-600">
            <span className={"size-2 rounded-full " + dot}/>
            <span>{label}</span>
            <strong className="ml-auto text-lg text-slate-900">{value}</strong>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative w-full max-w-md">
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-slate-500"/>
          <input type="search" value={search} onChange={e => setSearch(e.target.value)}
            aria-label="Buscar en catálogo" placeholder="Buscar por código, nombre o unidad…"
            className="field mt-0 pl-9"/>
        </label>
        <div className="flex flex-wrap rounded-md bg-slate-100 p-1">
          {[
            ["all", "Todos"],
            ["service", "Servicios"],
            ["supply", "Insumos"],
            ["product", "Productos"],
          ].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={kindFilter === key}
              onClick={() => setKindFilter(key)}
              className="rounded px-3 py-1 text-sm aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm">
              {label}
            </button>
          ))}
        </div>
      </div>

      {actionError && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{actionError}</p>}

      <div tabIndex={0} role="region" aria-label="Tabla del catálogo de prestaciones y productos"
        className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
            <tr className="border-b">
              <th scope="col" className="px-4 py-3">Código</th>
              <th scope="col" className="px-4 py-3">Descripción</th>
              <th scope="col" className="px-4 py-3">Tipo</th>
              <th scope="col" className="px-4 py-3">Unidad</th>
              <th scope="col" className="px-4 py-3 text-right">Precio vigente</th>
              {isAdmin && <th scope="col" className="px-4 py-3 text-right">Acciones</th>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.map(it => {
              const [kindLabel, kindBadge] = itemKindLabels[it.kind] || [it.kind, "bg-slate-100 text-slate-700"]
              return (
                <tr key={it.id} className="hover:bg-slate-50/70">
                  <th scope="row" className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                    {it.code}
                  </th>
                  <td className="px-4 py-3 font-medium text-slate-900">{it.name}</td>
                  <td className="px-4 py-3">
                    <span className={"inline-block rounded-full px-2.5 py-0.5 text-xs font-medium " + kindBadge}>
                      {kindLabel}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{it.unit}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                    {ars(it.current_price)}
                  </td>
                  {isAdmin && (
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" aria-label={"Editar " + it.name}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-teal-50 hover:text-teal-800"
                          onClick={() => setEditing(it)}>
                          <Pencil size={15}/>
                        </button>
                        <button type="button" aria-label={"Archivar " + it.name}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                          onClick={() => archiveItem(it)}>
                          <Trash2 size={15}/>
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              )
            })}
            {!filtered.length && (
              <tr>
                <td colSpan={isAdmin ? 6 : 5} className="px-4 py-10 text-center text-slate-600">
                  <Package className="mx-auto mb-2 text-slate-400" size={26}/>
                  No encontramos ítems con ese filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <ItemFormDialog item={editing} close={() => setEditing(null)} submit={saveItem}/>
      )}
    </div>
  )
}
