import React, { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import {
  Activity, CheckCircle2, ClipboardList, DoorOpen, FileEdit,
  FileText, History, Plus, Scale, Search, Stethoscope, Thermometer,
} from "lucide-react"
import { shortDate } from "../../data/patients"

const formatDateTime = iso => iso
  ? new Date(iso).toLocaleString("es-AR", {
      timeZone: "America/Argentina/Buenos_Aires",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  : ""

const formatKg = val => val != null && val !== ""
  ? Number(val).toLocaleString("es-AR", { maximumFractionDigits: 2 }) + " kg"
  : ""

const formatTemp = val => val != null && val !== ""
  ? Number(val).toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " °C"
  : ""

function tempSeverity(val) {
  if (val == null || val === "") return "normal"
  const n = Number(val)
  if (n >= 39.3) return "high"
  if (n <= 37.4) return "low"
  return "normal"
}

function ClinicalEncounterCard({ encounter, canWrite, onContinue, onAmend, onClose }) {
  const isSurgery = encounter.kind === "surgery"
  const note = encounter.latest_note
  const report = encounter.latest_surgery_report
  const isOpen = encounter.status === "open"
  const tempState = tempSeverity(note?.temperature_c)

  const tempStyle = tempState === "high"
    ? "border-red-200 bg-red-50 text-red-800"
    : tempState === "low"
      ? "border-sky-200 bg-sky-50 text-sky-900"
      : "border-slate-200 bg-slate-50 text-slate-700"

  const olderNotes = encounter.notes.slice(1)
  const olderReports = encounter.surgery_reports.slice(1)

  return (
    <article className="relative pl-6">
      {/* Nodo sobre la línea de tiempo */}
      <span aria-hidden="true" className={`absolute -left-[7px] top-5 size-3.5 rounded-full border-2 border-white shadow-sm ${
        isOpen ? "bg-amber-500" : isSurgery ? "bg-sky-600" : "bg-teal-700"
      }`}/>

      <div className="overflow-hidden rounded-xl border bg-white shadow-xs">
        {/* Encabezado de la consulta / cirugía */}
        <header className="flex flex-wrap items-start justify-between gap-2 border-b bg-slate-50/80 px-4 py-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isSurgery ? "bg-sky-100 text-sky-900" : "bg-teal-100 text-teal-800"
              }`}>
                {isSurgery ? <Activity size={12}/> : <Stethoscope size={12}/>}
                {isSurgery ? "Cirugía" : "Consulta"}
              </span>
              <time className="text-xs font-semibold text-slate-700">
                {shortDate(encounter.day)} · {encounter.opened_time} h
              </time>
              <span className="text-xs text-slate-500">· Edad: {encounter.age_at_visit}</span>
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                · <DoorOpen size={12}/>{encounter.room_name}
              </span>
            </div>
            <h3 className="text-base font-semibold text-slate-900">
              {isSurgery
                ? (encounter.surgery_type_name || "Procedimiento quirúrgico")
                : (note?.reason || "Atención clínica abierta")}
            </h3>
          </div>

          <div className="text-right">
            <p className="text-xs font-semibold text-slate-900">{encounter.veterinarian_name}</p>
            {encounter.veterinarian_specialty && (
              <p className="text-[11px] text-teal-700">{encounter.veterinarian_specialty}</p>
            )}
            <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${
              isOpen
                ? "bg-amber-100 text-amber-900"
                : "bg-emerald-100 text-emerald-800"
            }`}>
              {isOpen ? (note?.signed_at ? "Abierta · firmada" : "En curso · borrador") : "Cerrada"}
            </span>
          </div>
        </header>

        {/* Cuerpo clínico */}
        <div className="space-y-4 p-4 text-sm">
          {!isSurgery && note && (
            <>
              {/* Signos vitales + diagnóstico */}
              {(note.weight_kg || note.temperature_c || note.presumptive_diagnosis) && (
                <div className="flex flex-wrap items-center gap-2">
                  {note.weight_kg && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800">
                      <Scale size={13} className="text-teal-700"/>{formatKg(note.weight_kg)}
                    </span>
                  )}
                  {note.temperature_c && (
                    <span className={"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold " + tempStyle}>
                      <Thermometer size={13}/>{formatTemp(note.temperature_c)}
                      {tempState === "high" && " · Fiebre"}
                      {tempState === "low" && " · Baja"}
                    </span>
                  )}
                  {note.presumptive_diagnosis && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-900">
                      Dx: {note.presumptive_diagnosis}
                    </span>
                  )}
                </div>
              )}

              {/* Secciones estructuradas de la evolución */}
              <dl className="grid gap-3 text-xs sm:grid-cols-2">
                {note.history && (
                  <div className="rounded-lg bg-slate-50/70 p-3">
                    <dt className="font-semibold uppercase tracking-wide text-slate-500">Anamnesis</dt>
                    <dd className="mt-1 whitespace-pre-line text-slate-800">{note.history}</dd>
                  </div>
                )}
                {note.general_exam && (
                  <div className="rounded-lg bg-slate-50/70 p-3">
                    <dt className="font-semibold uppercase tracking-wide text-slate-500">Examen general</dt>
                    <dd className="mt-1 whitespace-pre-line text-slate-800">{note.general_exam}</dd>
                  </div>
                )}
                {note.specific_exam && (
                  <div className="rounded-lg bg-slate-50/70 p-3">
                    <dt className="font-semibold uppercase tracking-wide text-slate-500">Examen particular</dt>
                    <dd className="mt-1 whitespace-pre-line text-slate-800">{note.specific_exam}</dd>
                  </div>
                )}
                {note.treatment && (
                  <div className="rounded-lg border border-teal-100 bg-teal-50/50 p-3 sm:col-span-2">
                    <dt className="font-semibold uppercase tracking-wide text-teal-800">Tratamiento e indicaciones</dt>
                    <dd className="mt-1 whitespace-pre-line text-slate-900">{note.treatment}</dd>
                  </div>
                )}
              </dl>

              {note.amendment_reason && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  <strong>Corrección v{note.version}:</strong> {note.amendment_reason}
                </p>
              )}
            </>
          )}

          {!isSurgery && !note && (
            <p className="text-xs text-slate-600">Atención abierta sin evolución cargada todavía.</p>
          )}

          {isSurgery && report && (
            <dl className="grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg bg-sky-50/70 p-3 sm:col-span-2">
                <dt className="font-semibold uppercase tracking-wide text-sky-900">Resultado quirúrgico (Parte v{report.version})</dt>
                <dd className="mt-1 whitespace-pre-line text-slate-900">{report.outcome}</dd>
                <p className="mt-1.5 text-[11px] text-slate-600">
                  Cirujano efectivo: <strong>{report.surgeon_name}</strong> · {formatDateTime(report.started_at)} → {formatDateTime(report.ended_at)}
                </p>
              </div>
              {report.complications && (
                <div className="rounded-lg bg-slate-50/70 p-3">
                  <dt className="font-semibold uppercase tracking-wide text-slate-500">Complicaciones</dt>
                  <dd className="mt-1 whitespace-pre-line text-slate-800">{report.complications}</dd>
                </div>
              )}
              {report.aftercare && (
                <div className="rounded-lg border border-teal-100 bg-teal-50/50 p-3">
                  <dt className="font-semibold uppercase tracking-wide text-teal-800">Indicaciones postoperatorias</dt>
                  <dd className="mt-1 whitespace-pre-line text-slate-900">{report.aftercare}</dd>
                </div>
              )}
            </dl>
          )}

          {isSurgery && !report && (
            <p className="text-xs text-slate-600">
              Cirugía sin parte quirúrgico firmado todavía.{" "}
              <Link to="/quirofano" className="font-semibold text-teal-700 hover:underline">Abrir en Quirófano</Link>
            </p>
          )}

          {/* Historial de versiones anteriores (inmutabilidad clínica) */}
          {!!olderNotes.length && (
            <details className="rounded-lg border bg-slate-50/60 p-3 text-xs">
              <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                <History size={14} className="text-teal-700"/>
                Ver versiones anteriores ({olderNotes.length})
              </summary>
              <div className="mt-3 space-y-2.5 border-t pt-2.5">
                {olderNotes.map(old => (
                  <div key={old.id} className="rounded-lg border bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                      <span className="font-semibold text-slate-800">Versión {old.version} · {old.author_name}</span>
                      <time>{formatDateTime(old.signed_at)}</time>
                    </div>
                    <p className="mt-1 font-medium text-slate-800">{old.reason}</p>
                    {(old.weight_kg || old.temperature_c) && (
                      <p className="mt-0.5 text-slate-600">
                        {[formatKg(old.weight_kg), formatTemp(old.temperature_c)].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    {old.presumptive_diagnosis && <p className="mt-1"><strong>Dx:</strong> {old.presumptive_diagnosis}</p>}
                    {old.treatment && <p className="mt-1 text-slate-700">{old.treatment}</p>}
                  </div>
                ))}
              </div>
            </details>
          )}

          {!!olderReports.length && (
            <details className="rounded-lg border bg-slate-50/60 p-3 text-xs">
              <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
                <History size={14} className="text-sky-700"/>
                Ver partes quirúrgicos anteriores ({olderReports.length})
              </summary>
              <div className="mt-3 space-y-2 border-t pt-2.5">
                {olderReports.map(old => (
                  <div key={old.id} className="rounded-lg border bg-white p-3">
                    <p className="font-semibold text-slate-800">
                      Parte v{old.version} · {old.surgeon_name} · {formatDateTime(old.signed_at)}
                    </p>
                    <p className="mt-1 text-slate-700">{old.outcome}</p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>

        {/* Pie con firma y acciones */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t bg-slate-50/50 px-4 py-2.5 text-xs text-slate-600">
          <span>
            {!isSurgery && note?.signed_at
              ? `Firmada el ${formatDateTime(note.signed_at)} por ${note.author_name} · v${note.version}`
              : isSurgery && report?.signed_at
                ? `Parte firmado el ${formatDateTime(report.signed_at)} por ${report.surgeon_name} · v${report.version}`
                : "Pendiente de firma profesional"}
          </span>

          <div className="flex flex-wrap gap-2">
            {isSurgery && (
              <Link to="/quirofano" className="secondary py-1 text-xs">
                <FileText size={13}/>Ver en Quirófano
              </Link>
            )}
            {canWrite && !isSurgery && isOpen && (!note || !note.signed_at) && (
              <button type="button" className="secondary py-1 text-xs" onClick={onContinue}>
                <FileEdit size={13}/>Continuar / Firmar
              </button>
            )}
            {canWrite && !isSurgery && isOpen && note?.signed_at && (
              <button type="button" className="primary py-1 text-xs" onClick={onClose}>
                <CheckCircle2 size={13}/>Cerrar consulta
              </button>
            )}
            {canWrite && !isSurgery && note?.signed_at && (
              <button type="button" className="secondary py-1 text-xs" onClick={onAmend}>
                <FileEdit size={13}/>Corregir (v{note.version + 1})
              </button>
            )}
          </div>
        </footer>
      </div>
    </article>
  )
}

export default function ClinicalHistoryPanel({
  patient,
  account,
  encounters = [],
  vets = [],
  rooms = [],
  onCloseEncounter,
}) {
  const canWrite = account?.role === "admin" || account?.role === "veterinarian"
  const canCreateNew = canWrite && !patient.deceasedOn
  const [kindFilter, setKindFilter] = useState("all")
  const [query, setQuery] = useState("")
  const navigate = useNavigate()
  const editVisit = id => navigate(`/consultas/${patient.id}/${id}`, { state: { fromProfile: true } })
  const [actionError, setActionError] = useState("")

  // Signos vitales más recientes y tendencia de peso
  const notesWithWeight = encounters
    .map(e => ({ day: e.day, weight: e.latest_note?.weight_kg }))
    .filter(x => x.weight != null)
  const latestWeight = notesWithWeight[0]?.weight ?? patient.weight ?? null
  const prevWeight = notesWithWeight[1]?.weight ?? null
  const weightDelta = latestWeight != null && prevWeight != null
    ? Number(latestWeight) - Number(prevWeight)
    : null

  const latestTemp = encounters.find(e => e.latest_note?.temperature_c != null)?.latest_note?.temperature_c ?? null
  const latestDx = encounters.find(e => e.latest_note?.presumptive_diagnosis)?.latest_note?.presumptive_diagnosis
    || encounters.find(e => e.kind === "surgery")?.surgery_type_name
    || "Sin diagnósticos registrados"

  const q = query.trim().toLowerCase()
  const filtered = encounters.filter(e => {
    if (kindFilter === "consultation" && e.kind !== "consultation") return false
    if (kindFilter === "surgery" && e.kind !== "surgery") return false
    if (kindFilter === "open" && e.status !== "open") return false
    if (!q) return true
    const haystack = [
      e.veterinarian_name,
      e.room_name,
      e.surgery_type_name,
      e.latest_note?.reason,
      e.latest_note?.history,
      e.latest_note?.general_exam,
      e.latest_note?.specific_exam,
      e.latest_note?.presumptive_diagnosis,
      e.latest_note?.treatment,
      e.latest_surgery_report?.outcome,
      e.latest_surgery_report?.aftercare,
    ].filter(Boolean).join(" ").toLowerCase()
    return haystack.includes(q)
  })

  async function handleClose(encounterId) {
    setActionError("")
    try {
      await onCloseEncounter(encounterId)
    } catch (err) {
      setActionError(err.message)
    }
  }

  return (
    <div className="space-y-5">
      {/* Resumen clínico rápido */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-white p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Scale size={13} className="text-teal-700"/>Último peso
          </p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {latestWeight ? formatKg(latestWeight) : "Sin dato"}
          </p>
          <p className="text-xs text-slate-600">
            {weightDelta === null
              ? "Sin comparativa previa"
              : Math.abs(weightDelta) < 0.05
                ? "Estable respecto al control anterior"
                : `${weightDelta > 0 ? "+" : ""}${weightDelta.toLocaleString("es-AR", { maximumFractionDigits: 2 })} kg vs. anterior`}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Thermometer size={13} className="text-teal-700"/>Última temperatura
          </p>
          <p className="mt-1 text-lg font-semibold text-slate-900">
            {latestTemp ? formatTemp(latestTemp) : "Sin dato"}
          </p>
          <p className="text-xs text-slate-600">
            {latestTemp
              ? tempSeverity(latestTemp) === "high"
                ? "Por encima del rango normal"
                : tempSeverity(latestTemp) === "low"
                  ? "Por debajo del rango normal"
                  : "Dentro de parámetros normales"
              : "Aún sin medición"}
          </p>
        </div>

        <div className="rounded-xl border bg-white p-3.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <ClipboardList size={13} className="text-teal-700"/>Último diagnóstico
          </p>
          <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900" title={latestDx}>
            {latestDx}
          </p>
        </div>
      </div>

      {/* Barra de filtros + acción */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap rounded-md bg-slate-100 p-1">
          {[
            ["all", `Todas (${encounters.length})`],
            ["consultation", "Consultas"],
            ["surgery", "Cirugías"],
            ["open", "Abiertas"],
          ].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={kindFilter === key}
              onClick={() => setKindFilter(key)}
              className="rounded px-2.5 py-1 text-xs font-medium aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm">
              {label}
            </button>
          ))}
        </div>

        <div className="relative min-w-48 flex-1">
          <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-3 top-2.5 text-slate-500"/>
          <input type="search" aria-label="Buscar dentro de la historia clínica"
            value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Buscar diagnóstico, examen o tratamiento…"
            className="field mt-0 py-1.5 pl-8 text-xs"/>
        </div>

        {canCreateNew && (
          <button type="button" disabled={!vets.length || !rooms.length}
            onClick={() => editVisit("nueva")}
            className="primary disabled:opacity-50">
            <Plus size={15}/>Nueva evolución
          </button>
        )}
      </div>

      {actionError && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
          {actionError}
        </p>
      )}

      {/* Línea de tiempo clínica */}
      {!filtered.length ? (
        <div className="rounded-xl border bg-slate-50 p-8 text-center text-slate-600">
          <ClipboardList className="mx-auto mb-3 text-teal-700" size={28}/>
          <p className="font-medium text-slate-800">
            {encounters.length
              ? "No encontramos evoluciones con ese filtro."
              : "Todavía no hay evoluciones en la historia clínica."}
          </p>
          {canCreateNew && !encounters.length && (
            <p className="mt-1 text-xs text-slate-600">
              Usá <strong>Nueva evolución</strong> para registrar la primera consulta con signos vitales, examen físico, diagnóstico y tratamiento.
            </p>
          )}
        </div>
      ) : (
        <div className="ml-2 space-y-5 border-l-2 border-slate-200 pb-2">
          {filtered.map(enc => (
            <ClinicalEncounterCard
              key={enc.id}
              encounter={enc}
              canWrite={canWrite}
              onContinue={() => editVisit(enc.id)}
              onAmend={() => editVisit(enc.id)}
              onClose={() => handleClose(enc.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
