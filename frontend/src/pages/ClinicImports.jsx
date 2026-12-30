import React, { useEffect, useRef, useState } from "react"
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react"

const columns = {
  id_tutor: ["ID de tutor", "cod_cliente", "id_cliente", "codigo_tutor"],
  tutor: ["Tutor", "propietario", "cliente", "nombre_tutor"],
  telefono: ["Teléfono", "tel", "tel_contacto", "celular"],
  email: ["Correo", "mail"],
  documento: ["Documento", "dni"],
  ficha: ["Ficha", "hc", "nro_ficha", "id_paciente"],
  paciente: ["Paciente", "mascota", "nombre_paciente"],
  especie: ["Especie"],
  raza: ["Raza"],
  sexo: ["Sexo"],
  nacimiento: ["Nacimiento", "fecha_nac", "fecha_nacimiento"],
}
const normalize = value => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "_")
const keys = Object.keys(columns)
const header = "\uFEFF" + keys.join(";") + "\r\n"
const example = header + [
  "T01;Ana Demo;1100000001;;;E01;Milo;Gato;Común;Macho;15/04/2021",
  "T01;Ana Demo;1100000001;;;E02;Luna;Perro;;Hembra;20/09/2020",
  "T02;Juan Demo;1100000002;;;E03;Pipa;Perro;;Hembra;",
].join("\r\n")

function download(name, data) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob([data], {type: "text/csv;charset=utf-8"}))
  link.download = name + ".csv"
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function guess(headers) {
  const result = {}
  for (const key of keys) {
    const matches = headers.filter(h => [key, ...columns[key]].map(normalize).includes(normalize(h)))
    if (matches.length === 1) result[key] = matches[0]
  }
  return result
}

export default function ClinicImports({ clinic, request, run, busy, back }) {
  const path = "clinics/" + clinic.id + "/imports"
  const input = useRef(null)
  const [file, setFile] = useState(null)
  const [sheet, setSheet] = useState(null)
  const [mapping, setMapping] = useState({})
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
      setFile(source)
      setMapping(guess(info.headers))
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

  return <>
    <button disabled={busy} className="flex items-center gap-2 font-medium text-teal-800" onClick={back}><ArrowLeft size={16}/>Volver a la ficha</button>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold">Migración de datos</h1>
      <span className="font-semibold text-teal-800">{clinic.name}</span>
    </div>
    <fieldset disabled={busy} className="min-w-0 space-y-5 rounded-2xl border bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><FileSpreadsheet className="text-teal-700" size={21}/>Tutores y pacientes</h2>
        <button className="secondary" onClick={() => download("plantilla-vektop", header)}><Download size={16}/>Plantilla CSV</button>
      </div>
      <div className="space-y-2 text-slate-600">
        <p>Usá una fila por paciente. Repetí el ID y los datos del tutor si tiene varias mascotas. Para cargar solo tutores, dejá vacíos los datos del paciente.</p>
        <p>CSV en UTF-8 o Excel XLSX con una hoja. Hasta 10.000 filas, 50 columnas y 5 MB. Conservá los códigos como texto y usá fechas DD/MM/AAAA.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" hidden accept=".xlsx,.csv" onChange={e => { inspect(e.target.files[0]); e.target.value = "" }}/>
        <button className="primary" onClick={() => input.current.click()}><Upload size={16}/>{sheet ? "Cambiar archivo" : "Elegir archivo"}</button>
        <button className="secondary" onClick={() => inspect(new File([example], "ejemplo.csv"), true)}>Probar con ejemplo</button>
        {busy && <span role="status">Procesando…</span>}
      </div>
      {sheet && <section className="space-y-4 border-t pt-4">
        <h2 className="break-words font-semibold">Asignar columnas · {file.name} · {sheet.rows} filas</h2>
        {demo && <p className="rounded-lg bg-teal-50 p-3 text-teal-900">Prueba sin guardar. Vas a ver dos tutores y tres pacientes si las fichas están disponibles.</p>}
        <p className="text-slate-600">Los campos sin columna se omiten. Si incluís pacientes, asigná también ficha, paciente y especie.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {keys.map((key, i) => <label key={key} className="min-w-0 font-medium">
            {columns[key][0]}{i < 3 ? " *" : ""}
            <select className="field" value={mapping[key] || ""} onChange={e => {
              const next = {...mapping}
              if (e.target.value) next[key] = e.target.value
              else delete next[key]
              setMapping(next)
              setPreview(null)
              setConfirm(false)
            }}>
              <option value="">{i < 3 ? "Seleccionar" : "Omitir"}</option>
              {sheet.headers.map(h => <option key={h} value={h}>{h}</option>)}
            </select>
            <span className="mt-1 block truncate text-xs font-normal text-slate-500">{sheet.first[mapping[key]] || "—"}</span>
          </label>)}
        </div>
        <button className="primary" onClick={() => run(async () => {
          setConfirm(false)
          setPreview(null)
          setPreview(await upload("preview"))
        })}>Validar y ver vista previa</button>
      </section>}
      {preview && <section className="space-y-4 border-t pt-4">
        <h2 className="text-base font-semibold">Vista previa · Sin guardar</h2>
        <p>{preview.owners} tutores nuevos · {preview.reused} tutores existentes · {preview.pets} pacientes nuevos</p>
        {preview.errors.length > 0 ? <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-amber-950">
          <strong>Hay {preview.errors.length} filas para corregir. Volvé a cargar el archivo corregido.</strong>
          {preview.errors.slice(0, 8).map(e => <p key={e.row}>Fila {e.row} · {e.message}</p>)}
          <button className="secondary" onClick={() => download("errores", "\uFEFFFila;Motivo\r\n" + preview.errors.map(e => e.row + ";" + e.message).join("\r\n"))}>Descargar errores</button>
        </div> : !preview.proof ? <p>Todos los tutores ya están registrados. No hay altas nuevas.</p> :
          <p className="font-medium text-teal-800">Validación correcta. Revisá la muestra de hasta 10 filas.</p>}
        <div className="divide-y rounded-xl border">
          {preview.sample.map(r => <div key={r.row} className="grid gap-1 break-words p-3 sm:grid-cols-[4rem_1fr_1fr_1fr]">
            <span className="text-slate-500">Fila {r.row}</span>
            <span>{r.tutor} · {r.id_tutor}</span><b>{r.paciente ? r.paciente + " · " + r.ficha : "Solo tutor"}</b>
            <span>{[r.especie, r.raza, r.sexo, r.nacimiento].filter(Boolean).join(" · ")}</span>
          </div>)}
        </div>
        {preview.proof && !demo && <div className="space-y-3">
          <label className="flex items-center gap-2"><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)}/>Revisé los vínculos y confirmo que los datos corresponden a {clinic.name}.</label>
          <button className="primary" disabled={!confirm} onClick={commit}>Confirmar importación</button>
        </div>}
      </section>}
      {result && <div role="status" className="flex items-center gap-3 rounded-xl bg-teal-50 p-4 text-teal-900">
        <CheckCircle2 className="shrink-0"/><p><b>{result.reverted ? "Lote revertido" : "Importación verificada"}</b> · {result.owners} tutores y {result.pets} pacientes en {clinic.name}. {!result.reverted && "Los datos guardados y sus vínculos coinciden con la carga."}</p>
      </div>}
      <section className="space-y-3 border-t pt-4">
        <h2 className="text-base font-semibold">Historial de lotes</h2>
        {!batches.length && !busy && <p className="text-slate-500">Todavía no se importaron datos.</p>}
        {batches.map(b => <div className="space-y-2" key={b.id}>
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0"><p className="font-medium">{b.owners} tutores · {b.pets} pacientes · {b.reverted ? "Revertido" : "Verificado al importar"}</p>
              <p className="break-words text-xs text-slate-500">{new Date(b.created).toLocaleString("es-AR")} · {b.actor} · {b.id.slice(0,8)}</p></div>
            {!b.reverted && <div className="flex flex-wrap gap-2 sm:ml-auto">
              <button className="secondary" onClick={() => run(async () => {
                setCheck(null)
                setResult(null)
                setUndo(null)
                setCheck(await request(path, { action: "verify", batch: b.id }))
              })}>Verificar lote</button>
              <button className="secondary" onClick={() => setUndo(b.id)}>Revertir lote</button>
            </div>}
          </div>
          {check?.id === b.id && <p role="status" className={check.matches ? "text-teal-800" : "text-amber-900"}>
            {check.matches ? "Los registros y vínculos creados coinciden con la importación original." : "Hay registros modificados o faltantes desde la importación. Revisá los cambios con la clínica."}
          </p>}
          {undo === b.id && <div className="space-y-3 rounded-xl bg-amber-50 p-3">
            <p>Se eliminarán los registros creados por este lote. Si hay cambios o nuevos vínculos, se cancelará la operación.</p>
            <button className="secondary mr-2" onClick={() => setUndo(null)}>Cancelar</button>
            <button className="primary bg-rose-700!" onClick={() => revert(b)}>Confirmar reversión</button>
          </div>}
        </div>)}
      </section>
    </fieldset>
  </>
}
