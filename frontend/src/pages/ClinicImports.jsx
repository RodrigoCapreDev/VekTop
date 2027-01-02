import React, { useEffect, useRef, useState } from "react"
import { ArrowLeft, CheckCircle2, ChevronDown, Download, FileSpreadsheet, Package, Upload } from "lucide-react"
import CatalogImportPanel from "../components/catalog/CatalogImportPanel"
import { downloadCsvFile } from "../data/catalogImport"

const ownerColumns = {
  tutor: ["Tutor / Dueño", "tutor", "nombre_del_dueno", "nombre_dueno", "dueno", "propietario", "cliente", "nombre_tutor", "responsable"],
  telefono: ["Teléfono", "telefono", "telefono_del_dueno", "telefono_dueno", "tel", "tel_contacto", "celular", "whatsapp"],
  email: ["Correo / Email", "email", "email_del_dueno", "email_dueno", "correo", "correo_del_dueno", "mail"],
  documento: ["Documento / DNI", "documento", "dni", "cuit", "cuil"],
  id_tutor: ["ID de tutor (opcional)", "id_tutor", "cod_cliente", "id_cliente", "codigo_tutor", "nro_cliente"],
}

const petCoreColumns = {
  ficha: ["Ficha / ID", "ficha", "id", "hc", "nro_ficha", "id_paciente", "historia_clinica"],
  paciente: ["Paciente / Nombre", "paciente", "nombre", "mascota", "nombre_paciente", "nombre_mascota"],
  especie: ["Especie", "especie"],
  raza: ["Raza", "raza"],
  sexo: ["Sexo", "sexo", "genero"],
  nacimiento: ["Fecha de nacimiento", "nacimiento", "fecha_de_nacimiento", "fecha_nac", "fecha_nacimiento", "f_nac"],
  color: ["Color / Pelaje", "color", "pelaje", "color_pelaje", "manto"],
  castrado: ["Castrado", "castrado", "esterilizado", "castrada", "esterilizada"],
}

const petExtraColumns = {
  reproductor: ["Reproductor", "reproductor", "reproductora"],
  defuncion: ["Fecha de defunción", "defuncion", "fecha_de_defuncion", "fecha_defuncion", "fallecido", "fallecimiento", "obito"],
  proxima_vacuna: ["Próxima vacuna", "proxima_vacuna", "prox_vacuna"],
  ultima_visita: ["Última visita", "ultima_visita", "ultima_consulta"],
  fecha_alta: ["Fecha de alta", "fecha_alta", "fecha_de_alta", "alta"],
  notas: ["Notas", "notas", "observaciones", "comentarios"],
}

const columns = { ...ownerColumns, ...petCoreColumns, ...petExtraColumns }
const normalize = value =>
  String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")

const keys = Object.keys(columns)
const templateKeys = [
  "id_tutor", "tutor", "telefono", "email", "documento",
  "ficha", "paciente", "especie", "raza", "sexo", "nacimiento", "color", "castrado",
]
const header = "\uFEFF" + templateKeys.join(";") + "\r\n"
const example = header + [
  "T01;Ana Demo;1100000001;;;E01;Milo;Gato;Común;Macho;15/04/2021;Atigrado;Sí",
  "T01;Ana Demo;1100000001;;;E02;Luna;Perro;;Hembra;20/09/2020;Negro;No",
  "T02;Juan Demo;1100000002;;;E03;Pipa;Perro;;Hembra;;Blanco;",
].join("\r\n")

function guess(headers) {
  const result = {}
  const used = new Set()
  for (const key of keys) {
    const aliases = new Set([key, ...columns[key]].map(normalize))
    const matches = headers.filter(h => !used.has(h) && aliases.has(normalize(h)))
    if (matches.length === 1) {
      result[key] = matches[0]
      used.add(matches[0])
    }
  }
  return result
}

function formatBatchSummary(b) {
  if (b.dataset === "catalog") {
    const parts = [`Catálogo · ${b.items} ${b.items === 1 ? "ítem nuevo" : "ítems nuevos"}`]
    if (b.updated) parts.push(`${b.updated} ${b.updated === 1 ? "actualizado" : "actualizados"}`)
    return parts.join(" · ")
  }
  return `${b.owners} tutores · ${b.pets} pacientes`
}

export default function ClinicImports({ clinic, request, run, busy, back }) {
  const path = "clinics/" + clinic.id + "/imports"
  const input = useRef(null)
  const [section, setSection] = useState("patients")
  const [file, setFile] = useState(null)
  const [sheet, setSheet] = useState(null)
  const [mapping, setMapping] = useState({})
  const [showExtraFields, setShowExtraFields] = useState(false)
  const [preview, setPreview] = useState(null)
  const [batches, setBatches] = useState([])
  const [result, setResult] = useState(null)
  const [undo, setUndo] = useState(null)
  const [demo, setDemo] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [check, setCheck] = useState(null)

  useEffect(() => {
    run(async () => setBatches(await request(path)))
  }, [path])

  function upload(action, source = file) {
    const data = new FormData()
    data.set("action", action)
    data.set("dataset", "patients")
    data.set("file", source)
    data.set("mapping", JSON.stringify(mapping))
    if (action === "apply") data.set("proof", preview.proof)
    return request(path, data)
  }

  function inspect(source, sample = false) {
    if (!source) return
    run(async () => {
      setSheet(null)
      setPreview(null)
      setResult(null)
      setUndo(null)
      setConfirm(false)
      setDemo(sample)
      const info = await upload("inspect", source)
      const guessed = guess(info.headers)
      setFile(source)
      setMapping(guessed)
      setShowExtraFields(Object.keys(petExtraColumns).some(k => guessed[k]))
      setSheet(info)
    })
  }

  function commit() {
    run(async () => {
      const batch = await upload("apply")
      setResult(batch)
      setSheet(null)
      setFile(null)
      setPreview(null)
      setBatches([batch, ...batches])
    })
  }

  function revert(batch) {
    run(async () => {
      const updated = await request(path, { action: "revert", batch: batch.id })
      setResult(updated)
      setCheck(null)
      setUndo(null)
      setPreview(null)
      setBatches(batches.map(b => b.id === batch.id ? updated : b))
    })
  }

  function renderMappingGrid(groupObj, requiredKeys = []) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.keys(groupObj).map(key => {
          const isReq = requiredKeys.includes(key)
          return (
            <label key={key} className="min-w-0 text-xs font-medium text-slate-700">
              {groupObj[key][0]}{isReq ? " *" : ""}
              <select className="field mt-1" value={mapping[key] || ""} onChange={e => {
                const next = { ...mapping }
                if (e.target.value) next[key] = e.target.value
                else delete next[key]
                setMapping(next)
                setPreview(null)
                setConfirm(false)
              }}>
                <option value="">{isReq ? "Seleccionar" : "Omitir"}</option>
                {sheet.headers.map(h => <option key={h} value={h}>{h}</option>)}
              </select>
              <span className="mt-1 block truncate font-normal text-slate-500">
                {sheet.first[mapping[key]] || "—"}
              </span>
            </label>
          )
        })}
      </div>
    )
  }

  return <>
    <button disabled={busy} className="flex items-center gap-2 font-medium text-teal-800" onClick={back}>
      <ArrowLeft size={16}/>Volver a la ficha
    </button>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold">Migración de datos</h1>
      <span className="font-semibold text-teal-800">{clinic.name}</span>
    </div>

    <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 w-fit">
      <button type="button" aria-pressed={section === "patients"}
        onClick={() => { setSection("patients"); setResult(null) }}
        className="inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium text-slate-700 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
        <FileSpreadsheet size={16}/>Tutores y pacientes
      </button>
      <button type="button" aria-pressed={section === "catalog"}
        onClick={() => { setSection("catalog"); setResult(null) }}
        className="inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium text-slate-700 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
        <Package size={16}/>Catálogo y precios
      </button>
    </div>

    <fieldset disabled={busy} className="min-w-0 space-y-5 border-t pt-5">
      {section === "patients" ? <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <FileSpreadsheet className="text-teal-700" size={21}/>Tutores y pacientes
          </h2>
          <button type="button" className="secondary" onClick={() => downloadCsvFile("plantilla-vetline", header)}>
            <Download size={16}/>Plantilla CSV
          </button>
        </div>
        <div className="space-y-2 text-slate-600">
          <p>
            Usá una fila por paciente. Si el archivo exportado de otro sistema no trae <strong>ID de tutor</strong>, VetLine agrupa automáticamente las mascotas del mismo dueño por documento, correo o nombre y teléfono.
          </p>
          <p className="text-xs">
            CSV (UTF-8 o Windows/Excel) o Excel XLSX con una hoja. Hasta 10.000 filas, 50 columnas y 5 MB. Acepta fechas DD/MM/AAAA o AAAA-MM-DD, color, castrado, fecha de defunción (se cargan inactivos) y fechas históricas en notas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={input} type="file" hidden accept=".xlsx,.csv" onChange={e => { inspect(e.target.files[0]); e.target.value = "" }}/>
          <button type="button" className="primary" onClick={() => input.current.click()}>
            <Upload size={16}/>{sheet ? "Cambiar archivo" : "Elegir archivo"}
          </button>
          <button type="button" className="secondary" onClick={() => inspect(new File([example], "ejemplo.csv"), true)}>
            Probar con ejemplo
          </button>
          {busy && <span role="status">Procesando…</span>}
        </div>
        {sheet && <section className="space-y-4 border-t pt-4">
          <h2 className="break-words font-semibold">Asignar columnas · {file.name} · {sheet.rows} filas</h2>
          {demo && <p className="rounded-lg bg-teal-50 p-3 text-teal-900">Prueba sin guardar. Vas a ver dos tutores y tres pacientes si las fichas están disponibles.</p>}
          <p className="text-xs text-slate-600">
            Solo <strong>Tutor / Dueño</strong> es obligatorio. Si incluís pacientes, asigná también <strong>Ficha / ID</strong>, <strong>Paciente / Nombre</strong> y <strong>Especie</strong>.
          </p>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Datos del tutor</h3>
            {renderMappingGrid(ownerColumns, ["tutor"])}
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Datos del paciente</h3>
            {renderMappingGrid(petCoreColumns)}
          </div>

          <div>
            <button type="button" onClick={() => setShowExtraFields(v => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-teal-800">
              <ChevronDown size={14} className={showExtraFields ? "rotate-180 transition-transform" : "transition-transform"}/>
              {showExtraFields ? "Ocultar campos históricos y defunción" : "Mostrar campos históricos y defunción (reproductor, vacunas, visitas, alta)"}
            </button>
            {showExtraFields && (
              <div className="mt-3">
                {renderMappingGrid(petExtraColumns)}
              </div>
            )}
          </div>

          <button type="button" className="primary" onClick={() => run(async () => {
            setConfirm(false)
            setPreview(null)
            setPreview(await upload("preview"))
          })}>Validar y ver vista previa</button>
        </section>}
        {preview && <section className="space-y-4 border-t pt-4">
          <h2 className="text-base font-semibold">Vista previa · Sin guardar</h2>
          <p>
            {preview.owners} tutores nuevos · {preview.reused} tutores existentes · {preview.pets} pacientes nuevos
            {preview.deceased > 0 && ` (${preview.deceased} fallecidos, se cargan inactivos)`}
          </p>
          {preview.errors.length > 0 ? <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-amber-950">
            <strong>Hay {preview.errors.length} filas para corregir. Volvé a cargar el archivo corregido.</strong>
            {preview.errors.slice(0, 8).map(e => <p key={e.row}>Fila {e.row} · {e.message}</p>)}
            <button type="button" className="secondary" onClick={() => downloadCsvFile("errores", "\uFEFFFila;Motivo\r\n" + preview.errors.map(e => e.row + ";" + e.message).join("\r\n"))}>
              Descargar errores
            </button>
          </div> : !preview.proof ? <p>Todos los tutores ya están registrados. No hay altas nuevas.</p> :
            <p className="font-medium text-teal-800">Validación correcta. Revisá la muestra de hasta 10 filas.</p>}
          <div className="divide-y rounded-xl border">
            {preview.sample.map(r => <div key={r.row} className="grid gap-1 break-words p-3 sm:grid-cols-[4rem_1fr_1fr_1fr]">
              <span className="text-slate-500">Fila {r.row}</span>
              <span>{[r.tutor, r.id_tutor || r.telefono].filter(Boolean).join(" · ")}</span>
              <b>{r.paciente ? r.paciente + " · " + r.ficha : "Solo tutor"}</b>
              <span>
                {[r.especie, r.raza, r.sexo, r.nacimiento, r.color, r.defuncion ? `Fallecido (${r.defuncion})` : ""].filter(Boolean).join(" · ")}
              </span>
            </div>)}
          </div>
          {preview.proof && !demo && <div className="space-y-3">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)}/>
              Revisé los vínculos y confirmo que los datos corresponden a {clinic.name}.
            </label>
            <button type="button" className="primary" disabled={!confirm} onClick={commit}>Confirmar importación</button>
          </div>}
        </section>}
      </> : (
        <div className="space-y-4">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Package className="text-teal-700" size={21}/>Catálogo y precios
          </h2>
          <CatalogImportPanel
            allowDemo
            disabled={busy}
            confirmLabel={`Revisé los ítems y confirmo que corresponden al catálogo de ${clinic.name}.`}
            onRequest={(_action, formData) => {
              formData.set("dataset", "catalog")
              return request(path, formData)
            }}
            onApplied={batch => {
              setResult(batch)
              setBatches(prev => [batch, ...prev])
            }}
          />
        </div>
      )}

      {result && <div role="status" className="flex items-center gap-3 rounded-xl bg-teal-50 p-4 text-teal-900">
        <CheckCircle2 className="shrink-0"/>
        <p>
          <b>{result.reverted ? "Lote revertido" : "Importación verificada"}</b> · {formatBatchSummary(result)} en {clinic.name}.{" "}
          {!result.reverted && "Los datos guardados coinciden con la carga."}
        </p>
      </div>}

      <section className="space-y-3 border-t pt-4">
        <h2 className="text-base font-semibold">Historial de lotes</h2>
        {!batches.length && !busy && <p className="text-slate-500">Todavía no se importaron datos.</p>}
        {batches.map(b => {
          const canRevert = !b.reverted && !(b.dataset === "catalog" && b.updated > 0)
          return (
            <div className="space-y-2" key={b.id}>
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {formatBatchSummary(b)} · {b.reverted ? "Revertido" : "Verificado al importar"}
                  </p>
                  <p className="break-words text-xs text-slate-500">
                    {new Date(b.created).toLocaleString("es-AR")} · {b.actor} · {b.id.slice(0, 8)}
                    {b.dataset === "catalog" && b.updated > 0 && " · No reversible (actualizó precios existentes)"}
                  </p>
                </div>
                {!b.reverted && <div className="flex flex-wrap gap-2 sm:ml-auto">
                  <button type="button" className="secondary" onClick={() => run(async () => {
                    setCheck(null)
                    setResult(null)
                    setUndo(null)
                    setCheck(await request(path, { action: "verify", batch: b.id }))
                  })}>Verificar lote</button>
                  {canRevert && (
                    <button type="button" className="secondary" onClick={() => setUndo(b.id)}>Revertir lote</button>
                  )}
                </div>}
              </div>
              {check?.id === b.id && <p role="status" className={check.matches ? "text-teal-800" : "text-amber-900"}>
                {check.matches ? "Los registros creados coinciden con la importación original." : "Hay registros modificados o faltantes desde la importación. Revisá los cambios con la clínica."}
              </p>}
              {undo === b.id && <div className="space-y-3 rounded-xl bg-amber-50 p-3">
                <p>Se eliminarán los registros creados por este lote. Si hay cambios o nuevos vínculos, se cancelará la operación.</p>
                <button type="button" className="secondary mr-2" onClick={() => setUndo(null)}>Cancelar</button>
                <button type="button" className="primary bg-rose-700!" onClick={() => revert(b)}>Confirmar reversión</button>
              </div>}
            </div>
          )
        })}
      </section>
    </fieldset>
  </>
}
