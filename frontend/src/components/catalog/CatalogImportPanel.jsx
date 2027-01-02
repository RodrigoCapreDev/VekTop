import React, { useId, useRef, useState } from "react"
import { Check, ChevronDown, Download, Upload } from "lucide-react"
import { ars, itemBadge, itemCategories } from "../../data/billing"
import {
  advancedCatalogKeys,
  catalogColumns,
  catalogExampleCsv,
  catalogTemplateCsv,
  downloadCsvFile,
  guessCatalogMapping,
  mainCatalogKeys,
} from "../../data/catalogImport"

const actionBadge = {
  crear: ["Nuevo", "bg-teal-50 text-teal-800"],
  actualizar: ["Actualizar", "bg-amber-50 text-amber-900"],
  sin_cambios: ["Sin cambios", "bg-slate-100 text-slate-600"],
}

export default function CatalogImportPanel({
  onRequest,
  onApplied,
  allowDemo = false,
  confirmLabel = "",
  disabled = false,
}) {
  const idPrefix = useId()
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [sheet, setSheet] = useState(null)
  const [mapping, setMapping] = useState({})
  const [defaultCategory, setDefaultCategory] = useState("")
  const [updateExisting, setUpdateExisting] = useState(true)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [preview, setPreview] = useState(null)
  const [demo, setDemo] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const isBusy = busy || disabled

  function buildFormData(action, source = file) {
    const data = new FormData()
    data.set("action", action)
    data.set("file", source)
    data.set("mapping", JSON.stringify(mapping))
    if (defaultCategory) data.set("default_category", defaultCategory)
    if (updateExisting) data.set("update_existing", "true")
    if (action === "apply" && preview?.proof) data.set("proof", preview.proof)
    return data
  }

  async function inspect(source, isDemo = false) {
    if (!source) return
    setBusy(true)
    setError("")
    setSheet(null)
    setPreview(null)
    setConfirm(false)
    setDemo(isDemo)
    try {
      const data = new FormData()
      data.set("action", "inspect")
      data.set("file", source)
      const info = await onRequest("inspect", data)
      const guessed = guessCatalogMapping(info.headers || [])
      setFile(source)
      setMapping(guessed)
      setShowAdvanced(advancedCatalogKeys.some(k => guessed[k]))
      setSheet(info)
    } catch (err) {
      setError(err instanceof TypeError ? "No pudimos conectar con el servidor." : err.message)
    } finally {
      setBusy(false)
    }
  }

  async function runPreview() {
    if (!file) return
    setBusy(true)
    setError("")
    setConfirm(false)
    setPreview(null)
    try {
      const data = await onRequest("preview", buildFormData("preview"))
      setPreview(data)
    } catch (err) {
      setError(err instanceof TypeError ? "No pudimos conectar con el servidor." : err.message)
    } finally {
      setBusy(false)
    }
  }

  async function commit() {
    if (!file || !preview?.proof) return
    setBusy(true)
    setError("")
    try {
      const res = await onRequest("apply", buildFormData("apply"))
      setSheet(null)
      setFile(null)
      setPreview(null)
      setConfirm(false)
      await onApplied?.(res)
    } catch (err) {
      setError(err instanceof TypeError ? "No pudimos conectar con el servidor." : err.message)
    } finally {
      setBusy(false)
    }
  }

  function updateMap(key, value) {
    setMapping(prev => {
      const next = { ...prev }
      if (value) next[key] = value
      else delete next[key]
      return next
    })
    setPreview(null)
    setConfirm(false)
  }

  return (
    <fieldset disabled={isBusy} className="min-w-0 space-y-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 text-slate-600">
          <p>
            Subí una planilla <strong>CSV o Excel (.xlsx)</strong> con productos, farmacia, alimentos, vacunas, estudios o prestaciones.
          </p>
          <p className="text-xs">
            Si el archivo es de un solo rubro (por ejemplo, solo <em>Farmacia</em> o solo <em>Alimentos</em>), elegilo como rubro por defecto y omití esa columna. Si no tiene código, VetLine genera uno automático.
          </p>
        </div>
        <button type="button" className="secondary shrink-0"
          onClick={() => downloadCsvFile("plantilla-catalogo-vetline", catalogTemplateCsv)}>
          <Download size={15}/>Plantilla CSV
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input ref={inputRef} type="file" hidden accept=".xlsx,.csv"
          onChange={e => { inspect(e.target.files[0]); e.target.value = "" }}/>
        <button type="button" className="primary" onClick={() => inputRef.current.click()}>
          <Upload size={15}/>{sheet ? "Cambiar archivo" : "Elegir archivo"}
        </button>
        {allowDemo && (
          <button type="button" className="secondary"
            onClick={() => inspect(new File([catalogExampleCsv], "ejemplo-catalogo.csv"), true)}>
            Probar con ejemplo
          </button>
        )}
        {isBusy && <span role="status" className="text-xs text-slate-600">Procesando…</span>}
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
          {error}
        </p>
      )}

      {sheet && (
        <section className="space-y-4 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="break-words font-semibold text-slate-900">
              Asignar columnas · {file.name} · {sheet.rows} filas
            </h3>
            {demo && (
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800">
                Prueba sin guardar
              </span>
            )}
          </div>

          <div className="grid gap-3 rounded-xl bg-slate-50 p-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor={idPrefix + "-def-cat"} className="block text-xs font-medium text-slate-700">
                Rubro por defecto (si la fila no indica rubro)
              </label>
              <select id={idPrefix + "-def-cat"} className="field mt-1 bg-white"
                value={defaultCategory}
                onChange={e => { setDefaultCategory(e.target.value); setPreview(null); setConfirm(false) }}>
                <option value="">Automático (Farmacia si no hay columna)</option>
                {itemCategories.map(c => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 self-end py-1 text-xs text-slate-700">
              <input type="checkbox" checked={updateExisting} className="mt-0.5 size-4 shrink-0 rounded"
                onChange={e => { setUpdateExisting(e.target.checked); setPreview(null); setConfirm(false) }}/>
              <span>
                <strong className="block text-slate-900">Actualizar precios si ya existe</strong>
                Si coincide el código (o el nombre cuando no hay código), actualiza el precio vigente.
              </span>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {mainCatalogKeys.map(key => {
              const required = key === "nombre"
              return (
                <label key={key} className="min-w-0 text-xs font-medium text-slate-700">
                  {catalogColumns[key][0]}{required ? " *" : ""}
                  <select className="field mt-1" value={mapping[key] || ""}
                    onChange={e => updateMap(key, e.target.value)}>
                    <option value="">{required ? "Seleccionar" : "Omitir"}</option>
                    {sheet.headers.map(h => <option key={h} value={h}>{h}</option>)}
                  </select>
                  <span className="mt-1 block truncate font-normal text-slate-500">
                    {sheet.first?.[mapping[key]] || "—"}
                  </span>
                </label>
              )
            })}
          </div>

          <div>
            <button type="button" onClick={() => setShowAdvanced(v => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-teal-800">
              <ChevronDown size={14} className={showAdvanced ? "rotate-180 transition-transform" : "transition-transform"}/>
              {showAdvanced ? "Ocultar columnas opcionales (tipo y descuentos)" : "Mostrar columnas opcionales (tipo y descuentos)"}
            </button>
            {showAdvanced && (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                {advancedCatalogKeys.map(key => (
                  <label key={key} className="min-w-0 text-xs font-medium text-slate-700">
                    {catalogColumns[key][0]}
                    <select className="field mt-1" value={mapping[key] || ""}
                      onChange={e => updateMap(key, e.target.value)}>
                      <option value="">Omitir</option>
                      {sheet.headers.map(h => <option key={h} value={h}>{h}</option>)}
                    </select>
                    <span className="mt-1 block truncate font-normal text-slate-500">
                      {sheet.first?.[mapping[key]] || "—"}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <button type="button" className="primary" onClick={runPreview}>
            Validar y ver vista previa
          </button>
        </section>
      )}

      {preview && (
        <section className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">Vista previa · Sin guardar</h3>
            <p className="text-xs font-medium text-slate-700">
              {preview.created} nuevos · {preview.updated} a actualizar · {preview.unchanged} sin cambios
            </p>
          </div>

          {preview.errors.length > 0 ? (
            <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-xs text-amber-950">
              <strong className="block">
                Hay {preview.errors.length} {preview.errors.length === 1 ? "fila" : "filas"} para corregir. Revisá el archivo o las opciones de carga.
              </strong>
              {preview.errors.slice(0, 8).map(e => (
                <p key={e.row}>Fila {e.row} · {e.message}</p>
              ))}
              <button type="button" className="secondary"
                onClick={() => downloadCsvFile(
                  "errores-catalogo",
                  "\uFEFFFila;Motivo\r\n" + preview.errors.map(e => e.row + ";" + e.message).join("\r\n")
                )}>
                Descargar errores
              </button>
            </div>
          ) : !preview.proof ? (
            <p className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              Todos los ítems del archivo ya coinciden con el catálogo actual. No hay cambios para aplicar.
            </p>
          ) : (
            <p className="text-xs font-medium text-teal-800">
              Validación correcta. Revisá la muestra antes de confirmar.
            </p>
          )}

          {!!preview.sample?.length && (
            <div tabIndex={0} role="region" aria-label="Muestra de ítems del catálogo a importar"
              className="overflow-x-auto rounded-xl border bg-white">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                  <tr className="border-b">
                    <th scope="col" className="px-3 py-2">Fila</th>
                    <th scope="col" className="px-3 py-2">Acción</th>
                    <th scope="col" className="px-3 py-2">Código</th>
                    <th scope="col" className="px-3 py-2">Descripción</th>
                    <th scope="col" className="px-3 py-2">Rubro</th>
                    <th scope="col" className="px-3 py-2 text-right">Precio</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {preview.sample.map(r => {
                    const [actLabel, actStyle] = actionBadge[r.action] || [r.action, "bg-slate-100 text-slate-700"]
                    const [rubroLabel, rubroStyle] = itemBadge({ category: r.rubro, kind: r.tipo })
                    return (
                      <tr key={r.row}>
                        <td className="px-3 py-2 text-slate-500">{r.row}</td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span className={"inline-block rounded-full px-2 py-0.5 font-medium " + actStyle}>
                            {actLabel}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-slate-700">{r.codigo}</td>
                        <td className="px-3 py-2 font-medium text-slate-900">
                          {r.nombre}
                          {r.unidad && <span className="ml-1.5 font-normal text-slate-500">· {r.unidad}</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span className={"inline-block rounded-full px-2 py-0.5 font-medium " + rubroStyle}>
                            {rubroLabel}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                          {ars(r.precio)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {preview.proof && !demo && (
            <div className="space-y-3 pt-1">
              {confirmLabel && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)}/>
                  {confirmLabel}
                </label>
              )}
              <button type="button" className="primary disabled:opacity-50"
                disabled={Boolean(confirmLabel && !confirm)} onClick={commit}>
                <Check size={15}/>Confirmar carga del catálogo
              </button>
            </div>
          )}
        </section>
      )}
    </fieldset>
  )
}
