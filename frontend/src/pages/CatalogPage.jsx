import { toggleValue } from "../data/filterSelection"
import FilterMenu from "../components/FilterMenu"
import LoadingState from "../components/LoadingState"
import CatalogImportPanel from "../components/catalog/CatalogImportPanel"
import React, { useEffect, useId, useMemo, useRef, useState } from "react"
import { useOutletContext } from "react-router-dom"
import { Check, CheckCircle2, Package, Pencil, Percent, Plus, Search, Trash2, Upload, X } from "lucide-react"
import { authenticatedRequest as api } from "../useSession"
import {
  ars,
  discountScopeLabels,
  formatDiscountRule,
  itemBadge,
  itemCategories,
  itemCategoryMap,
  itemKindLabels,
} from "../data/billing"

const normalize = value =>
  (value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

const categoryGroups = [
  "Servicios clínicos",
  "Insumos y biológicos",
  "Productos y farmacia",
  "Bonificaciones y otros",
]

function ItemFormDialog({ item = {}, close, submit }) {
  const ref = useRef(null)
  const nameRef = useRef(null)
  const idPrefix = useId()
  const isEdit = Boolean(item.id)

  const initialCategory = item.category || (item.kind === "discount" ? "discount" : "pharmacy")
  const initialKind = item.kind || itemCategoryMap[initialCategory]?.kind || "product"
  const initialUnit = item.unit || itemCategoryMap[initialCategory]?.unit || "unidad"

  const [category, setCategory] = useState(initialCategory)
  const [kind, setKind] = useState(initialKind)
  const [code, setCode] = useState(item.code || "")
  const [name, setName] = useState(item.name || "")
  const [unit, setUnit] = useState(initialUnit)
  const [unitTouched, setUnitTouched] = useState(isEdit)
  const [price, setPrice] = useState(item.current_price ?? "")
  const [discountPercent, setDiscountPercent] = useState(item.discount_percent ?? "10")
  const [discountMode, setDiscountMode] = useState(
    isEdit ? (item.discount_percent != null ? "percent" : "fixed") : "percent"
  )
  const [appliesToKind, setAppliesToKind] = useState(item.applies_to_kind || "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [lastSaved, setLastSaved] = useState("")
  useEffect(() => { ref.current.showModal() }, [])

  const isDiscount = kind === "discount" || category === "discount"
  const catMeta = itemCategoryMap[category] || itemCategoryMap.other

  function handleCategoryChange(nextCategory) {
    setCategory(nextCategory)
    const meta = itemCategoryMap[nextCategory]
    if (meta) {
      if (nextCategory === "discount") {
        setKind("discount")
      } else if (nextCategory !== "other") {
        setKind(meta.kind)
      } else if (kind === "discount") {
        setKind("product")
      }
      if (!unitTouched) {
        setUnit(meta.unit)
      }
    }
  }

  function handleKindChange(nextKind) {
    setKind(nextKind)
    if (nextKind === "discount") {
      setCategory("discount")
    } else if (category === "discount") {
      const fallback = nextKind === "service" ? "consultation" : nextKind === "supply" ? "medical_supply" : "pharmacy"
      setCategory(fallback)
      if (!unitTouched) setUnit(itemCategoryMap[fallback].unit)
    }
  }

  async function save(e, keepOpen = false) {
    e.preventDefault()
    const form = e.currentTarget.closest("form")
    if (!form.reportValidity()) return
    setBusy(true)
    setError("")
    try {
      const payload = {
        id: item.id,
        code: code.trim().toUpperCase(),
        name: name.trim(),
        category: isDiscount ? "discount" : category,
        kind: isDiscount ? "discount" : kind,
        unit: isDiscount ? "descuento" : (unit.trim() || catMeta.unit),
        current_price: isDiscount
          ? (discountMode === "fixed" ? price : "0.00")
          : price,
        discount_percent: isDiscount && discountMode === "percent" ? discountPercent : null,
        applies_to_kind: isDiscount ? appliesToKind : "",
      }
      const saved = await submit(payload)
      if (keepOpen && !isEdit) {
        setLastSaved(`${saved.code} · ${saved.name}`)
        setCode("")
        setName("")
        setPrice("")
        if (isDiscount && discountMode === "percent") setDiscountPercent("10")
        requestAnimationFrame(() => nameRef.current?.focus())
      } else {
        ref.current.close()
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="panel m-auto w-[min(94vw,580px)] backdrop:bg-slate-900/35">
      <form className="grid gap-4 text-sm" onSubmit={e => save(e, false)}>
        <div className="flex items-center justify-between">
          <h1 id={idPrefix + "-title"} className="text-xl font-semibold">
            {isEdit ? "Editar ítem del catálogo" : "Nuevo ítem del catálogo"}
          </h1>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>

        {lastSaved && (
          <p role="status" className="flex items-center gap-2 rounded-lg bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">
            <CheckCircle2 size={15} className="shrink-0"/>
            Guardado: <strong>{lastSaved}</strong>. Podés cargar el siguiente.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={idPrefix + "-category"} className="block font-medium">Rubro</label>
            <select id={idPrefix + "-category"} className="field" value={category}
              onChange={e => handleCategoryChange(e.target.value)}>
              {categoryGroups.map(group => (
                <optgroup key={group} label={group}>
                  {itemCategories.filter(c => c.group === group).map(c => (
                    <option key={c.key} value={c.key}>{c.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={idPrefix + "-kind"} className="block font-medium">Tipo fiscal / descuento</label>
            <select id={idPrefix + "-kind"} className="field" value={kind}
              onChange={e => handleKindChange(e.target.value)}>
              <option value="service">Servicio (prestación clínica)</option>
              <option value="supply">Insumo (vacuna, descartable)</option>
              <option value="product">Producto (farmacia, alimento, venta)</option>
              <option value="discount">Descuento (bonificación)</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
          <div>
            <label htmlFor={idPrefix + "-name"} className="block font-medium">Descripción</label>
            <input ref={nameRef} id={idPrefix + "-name"} name="name" required autoFocus maxLength={180}
              pattern=".*\S.*" value={name} onChange={e => setName(e.target.value)}
              placeholder={isDiscount ? "Ej. 10% OFF en Productos" : "Ej. Amoxicilina + Clavulánico 250mg"}
              className="field"/>
          </div>
          <div>
            <label htmlFor={idPrefix + "-code"} className="block font-medium">
              Código {!isEdit && <span className="font-normal text-slate-500">(opcional)</span>}
            </label>
            <input id={idPrefix + "-code"} name="code" required={isEdit} maxLength={60}
              pattern={isEdit ? ".*\\S.*" : undefined}
              value={code} onChange={e => setCode(e.target.value)}
              placeholder={isEdit ? `${catMeta.prefix}-001` : `Auto (${catMeta.prefix}-001)`}
              className="field font-mono uppercase"/>
          </div>
        </div>

        {isDiscount ? (
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
                Configuración del descuento
              </span>
              <div className="ml-auto flex rounded-md bg-white p-0.5 ring-1 ring-emerald-200">
                <button type="button" aria-pressed={discountMode === "percent"}
                  onClick={() => setDiscountMode("percent")}
                  className="rounded px-2.5 py-1 text-xs font-medium aria-pressed:bg-emerald-700 aria-pressed:text-white">
                  Porcentaje (%)
                </button>
                <button type="button" aria-pressed={discountMode === "fixed"}
                  onClick={() => setDiscountMode("fixed")}
                  className="rounded px-2.5 py-1 text-xs font-medium aria-pressed:bg-emerald-700 aria-pressed:text-white">
                  Monto fijo ($)
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {discountMode === "percent" ? (
                <div>
                  <label htmlFor={idPrefix + "-pct"} className="block font-medium">Porcentaje (% OFF)</label>
                  <input id={idPrefix + "-pct"} name="discount_percent" type="number" step="0.01" min="0.01" max="100"
                    required value={discountPercent} onChange={e => setDiscountPercent(e.target.value)} placeholder="10"
                    className="field tabular-nums"/>
                </div>
              ) : (
                <div>
                  <label htmlFor={idPrefix + "-fixed"} className="block font-medium">Importe fijo a descontar (ARS)</label>
                  <input id={idPrefix + "-fixed"} name="current_price" type="number" step="0.01" min="0.01"
                    required value={Number(price || 0) > 0 ? price : ""}
                    onChange={e => setPrice(e.target.value)}
                    placeholder="5000" className="field tabular-nums"/>
                </div>
              )}
              <div>
                <label htmlFor={idPrefix + "-scope"} className="block font-medium">Aplica sobre</label>
                <select id={idPrefix + "-scope"} className="field" value={appliesToKind}
                  onChange={e => setAppliesToKind(e.target.value)}>
                  <option value="">Toda la venta</option>
                  <option value="product">Solo Productos</option>
                  <option value="service">Solo Servicios</option>
                  <option value="supply">Solo Insumos</option>
                </select>
              </div>
            </div>
            <p className="text-xs text-emerald-900">
              Al agregar este ítem en una comanda o venta, calcula automáticamente el descuento sobre{" "}
              <strong>{discountScopeLabels[appliesToKind] || "toda la venta"}</strong>.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={idPrefix + "-unit"} className="block font-medium">Unidad</label>
              <input id={idPrefix + "-unit"} name="unit" required maxLength={60} pattern=".*\S.*"
                value={unit} onChange={e => { setUnit(e.target.value); setUnitTouched(true) }}
                placeholder="unidad, dosis, consulta, bolsa, estudio"
                className="field"/>
            </div>
            <div>
              <label htmlFor={idPrefix + "-price"} className="block font-medium">Precio vigente (ARS)</label>
              <input id={idPrefix + "-price"} name="current_price" type="number" step="0.01" min="0" required
                value={price} onChange={e => setPrice(e.target.value)} placeholder="14500"
                className="field tabular-nums"/>
            </div>
          </div>
        )}

        <p className="text-xs text-slate-600">
          Modificar un ítem solo impacta en nuevas ventas y presupuestos; las comandas y comprobantes anteriores conservan su importe histórico.
        </p>

        {error && <p role="alert" className="text-red-700">{error}</p>}

        <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
          {!isEdit && (
            <button type="button" disabled={busy} onClick={e => save(e, true)}
              className="secondary disabled:opacity-50">
              <Plus size={15}/>Guardar y cargar otro
            </button>
          )}
          <button type="submit" disabled={busy} className="primary disabled:opacity-50">
            <Check size={16}/>{busy ? "Guardando…" : "Guardar ítem"}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function CatalogImportDialog({ close, onImported }) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto max-h-none w-[min(96vw,960px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b px-5 py-4">
          <div className="min-w-0">
            <h1 id={idPrefix + "-title"} className="text-lg font-semibold tracking-tight">
              Importar o actualizar catálogo
            </h1>
            <p className="text-xs text-slate-600">
              Cargá planillas de farmacia, vacunas, alimentos, laboratorios o prestaciones y actualizá precios masivamente.
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          <CatalogImportPanel
            onRequest={(_action, formData) => api("items/import", formData)}
            onApplied={summary => {
              onImported(summary)
              ref.current.close()
            }}
          />
        </div>
      </div>
    </dialog>
  )
}

export default function CatalogPage({ account }) {
  const { toggle } = useOutletContext()
  const isAdmin = account?.role === "admin"

  const [items, setItems] = useState(null)
  const [error, setError] = useState("")
  const [actionError, setActionError] = useState("")
  const [importNotice, setImportNotice] = useState("")
  const [retry, setRetry] = useState(0)
  const [search, setSearch] = useState("")
  const [kindFilter, setKindFilter] = useState([])
  const [categoryFilter, setCategoryFilter] = useState([])
  const [editing, setEditing] = useState(null)
  const [importing, setImporting] = useState(false)

  useEffect(() => {
    let active = true
    api("items").then(rows => {
      if (active) setItems(rows)
    }).catch(err => {
      if (active) setError(err.message)
    })
    return () => { active = false }
  }, [retry])

  const categoryCounts = useMemo(() => {
    const map = {}
    for (const it of items || []) {
      const key = it.category || "other"
      map[key] = (map[key] || 0) + 1
    }
    return map
  }, [items])

  async function saveItem(values) {
    const body = {
      code: values.code,
      name: values.name,
      category: values.category,
      kind: values.kind,
      unit: values.unit,
      current_price: values.current_price,
      discount_percent: values.discount_percent,
      applies_to_kind: values.applies_to_kind,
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
    if (kindFilter.length && !kindFilter.includes(it.kind)) return false
    if (categoryFilter.length && !categoryFilter.includes(it.category || "other")) return false
    const q = normalize(search)
    if (!q) return true
    const [badgeLabel] = itemBadge(it)
    const [kindLabel] = itemKindLabels[it.kind] || [""]
    return [it.code, it.name, it.unit, badgeLabel, kindLabel, formatDiscountRule(it)].some(v => normalize(v).includes(q))
  })

  const counts = {
    all: items.length,
    service: items.filter(i => i.kind === "service").length,
    supply: items.filter(i => i.kind === "supply").length,
    product: items.filter(i => i.kind === "product").length,
    discount: items.filter(i => i.kind === "discount").length,
  }

  function selectKind(key) {
    const kinds = key === "all" ? [] : toggleValue(kindFilter, key)
    setKindFilter(kinds)
    if (key === "all") setCategoryFilter([])
    else if (kinds.length) {
      setCategoryFilter(categoryFilter.filter(cat => cat === "other" || kinds.includes(itemCategoryMap[cat].kind)))
    }
  }

  function selectCategory(key) {
    const categories = key === "all" ? [] : toggleValue(categoryFilter, key)
    setCategoryFilter(categories)
    if (kindFilter.length && categories.some(cat => cat !== "other" && !kindFilter.includes(itemCategoryMap[cat].kind))) {
      setKindFilter([])
    }
  }

  return (
    <div className="w-full shrink-0">
      <div className="flex flex-wrap items-center gap-3">
        {toggle}
        <h1 className="text-2xl font-semibold tracking-tight">Catálogo</h1>
        <span className="text-sm text-slate-600">{items.length} ítems activos (ARS)</span>
        {isAdmin && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="secondary" onClick={() => { setImportNotice(""); setImporting(true) }}>
              <Upload size={15}/>Importar CSV / Excel
            </button>
            <button type="button" className="secondary border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
              onClick={() => setEditing({ category: "discount", kind: "discount" })}>
              <Percent size={15}/>Nuevo descuento
            </button>
            <button type="button" className="primary"
              onClick={() => setEditing(categoryFilter.length === 1 ? { category: categoryFilter[0] } : {})}>
              <Plus size={16}/>Nuevo ítem
            </button>
          </div>
        )}
      </div>

      {!isAdmin && (
        <p className="mt-3 rounded-lg border bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          Vista de consulta. Solo administración puede crear, editar precios o archivar ítems del catálogo.
        </p>
      )}

      {importNotice && (
        <div role="status" className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-teal-50 px-4 py-2.5 text-sm text-teal-900">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 size={16} className="shrink-0"/>{importNotice}
          </span>
          <button type="button" aria-label="Ocultar aviso" className="rounded p-1 text-teal-800 hover:bg-teal-100"
            onClick={() => setImportNotice("")}><X size={15}/></button>
        </div>
      )}

      <div className="my-4 space-y-3">
        <div role="group" aria-label="Tipo de ítem" className="flex flex-wrap gap-1.5">
          {[
            ["all", "Todos"], ["service", "Servicios"], ["supply", "Insumos"],
            ["product", "Productos"], ["discount", "Descuentos"],
          ].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={key === "all" ? !kindFilter.length : kindFilter.includes(key)}
              onClick={() => selectKind(key)}
              className="flex grow items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-teal-500 aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:text-teal-900">
              {label}<span className="text-xs tabular-nums text-teal-800">{counts[key]}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-52 max-w-lg flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
            <input type="search" value={search} onChange={e => setSearch(e.target.value)}
              aria-label="Buscar en catálogo" placeholder="Buscar por código, descripción o rubro…"
              className="field mt-0 pl-9"/>
          </label>
          <FilterMenu title="Filtrar por rubro" active={!!categoryFilter.length}
            label={categoryFilter.length > 1 ? categoryFilter.length + " rubros" : itemCategoryMap[categoryFilter[0]]?.label || "Todos los rubros"}>
            {close => <div className="p-1.5">
              {[{ key: "all", label: "Todos los rubros" }, ...itemCategories].map(({ key, label }) => (
                <button key={key} type="button" aria-pressed={key === "all" ? !categoryFilter.length : categoryFilter.includes(key)}
                  onClick={() => selectCategory(key)}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-slate-100 aria-pressed:bg-teal-50 aria-pressed:font-medium aria-pressed:text-teal-900">
                  {label}
                  <span className="ml-auto text-xs tabular-nums text-slate-500">{key === "all" ? items.length : categoryCounts[key] || 0}</span>
                  {(key === "all" ? !categoryFilter.length : categoryFilter.includes(key)) && <Check size={15} className="text-teal-700"/>}
                </button>
              ))}
              <div className="sticky bottom-0 flex justify-end border-t bg-white pt-1">
                <button type="button" className="px-3 py-2 font-semibold text-teal-800" onClick={close}>Listo</button>
              </div>
            </div>}
          </FilterMenu>
        </div>
      </div>

      {actionError && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{actionError}</p>}

      <div tabIndex={0} role="region" aria-label="Tabla del catálogo de prestaciones y productos"
        className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full min-w-[680px] border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
            <tr className="border-b">
              <th scope="col" className="px-4 py-3">Código</th>
              <th scope="col" className="px-4 py-3">Descripción</th>
              <th scope="col" className="px-4 py-3">Rubro</th>
              <th scope="col" className="px-4 py-3">Unidad / Alcance</th>
              <th scope="col" className="px-4 py-3 text-right">Precio / Valor</th>
              {isAdmin && <th scope="col" className="px-4 py-3 text-right">Acciones</th>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {filtered.map(it => {
              const [rubroLabel, rubroBadge] = itemBadge(it)
              const [kindLabel] = itemKindLabels[it.kind] || [it.kind]
              const isDiscount = it.kind === "discount"
              return (
                <tr key={it.id} className="hover:bg-slate-50/70">
                  <th scope="row" className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                    {it.code}
                  </th>
                  <td className="px-4 py-3 font-medium text-slate-900">{it.name}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className={"inline-block rounded-full px-2.5 py-0.5 text-xs font-medium " + rubroBadge}
                      title={`Tipo: ${kindLabel}`}>
                      {rubroLabel}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {isDiscount ? discountScopeLabels[it.applies_to_kind || ""] || "Toda la venta" : it.unit}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                    {isDiscount ? (
                      <span className="text-emerald-800">
                        {it.discount_percent != null
                          ? `−${Number(it.discount_percent).toLocaleString("es-AR", { maximumFractionDigits: 2 })}%`
                          : `−${ars(it.current_price)}`}
                      </span>
                    ) : (
                      <span className="text-slate-900">{ars(it.current_price)}</span>
                    )}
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
      {importing && (
        <CatalogImportDialog
          close={() => setImporting(false)}
          onImported={summary => {
            setImportNotice(
              `Catálogo actualizado: ${summary.created} ${summary.created === 1 ? "nuevo" : "nuevos"}` +
              (summary.updated ? ` · ${summary.updated} ${summary.updated === 1 ? "actualizado" : "actualizados"}` : "")
            )
            setRetry(n => n + 1)
          }}
        />
      )}
    </div>
  )
}
