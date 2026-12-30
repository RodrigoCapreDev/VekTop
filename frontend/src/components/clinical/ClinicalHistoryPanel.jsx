import React, { useEffect, useId, useRef, useState } from "react"
import { Link } from "react-router-dom"
import {
  Activity, Check, CheckCircle2, ClipboardList, DoorOpen, FileEdit,
  FileText, History, Plus, Scale, Search, Stethoscope, Thermometer, X,
} from "lucide-react"
import { shortDate } from "../../data/patients"
import { OverbookingBadge } from "../appointments/WaitTimer"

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

function EvolutionModal({
  mode,
  encounter,
  patient,
  account,
  vets,
  rooms,
  openAppointments,
  onCreateEncounter,
  onSaveNote,
  close,
}) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const isAdmin = account?.role === "admin"
  const isNew = mode === "new"
  const isAmend = mode === "amend"
  const existingNote = encounter?.latest_note

  const consultRooms = rooms.filter(r => r.kind !== "surgery")
  const selectableRooms = consultRooms.length ? consultRooms : rooms

  const [appointmentId, setAppointmentId] = useState(
    isNew && openAppointments.length ? openAppointments[0].id : ""
  )
  const [roomId, setRoomId] = useState(selectableRooms[0]?.id || "")
  const [vetId, setVetId] = useState(
    encounter?.veterinarian_id || account?.veterinarian_id || vets[0]?.id || ""
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const selectedAppt = openAppointments.find(a => a.id === appointmentId)

  async function handleSubmit(e, sign, closeEncounter) {
    e.preventDefault()
    const form = e.currentTarget.closest("form")
    if (!form.reportValidity()) return
    const values = Object.fromEntries(new FormData(form))
    setError("")
    setBusy(true)

    const notePayload = {
      weight_kg: values.weight_kg ? values.weight_kg : null,
      temperature_c: values.temperature_c ? values.temperature_c : null,
      reason: values.reason.trim(),
      history: (values.history || "").trim(),
      general_exam: (values.general_exam || "").trim(),
      specific_exam: (values.specific_exam || "").trim(),
      presumptive_diagnosis: (values.presumptive_diagnosis || "").trim(),
      treatment: (values.treatment || "").trim(),
      sign,
      close_encounter: closeEncounter,
      amendment_reason: (values.amendment_reason || "").trim(),
    }
    if (isAdmin && vetId) notePayload.author_id = vetId

    try {
      if (isNew) {
        const body = { kind: "consultation", note: notePayload }
        if (appointmentId) {
          body.appointment_id = appointmentId
        } else {
          body.pet_id = patient.id
          if (roomId) body.room_id = roomId
          if (isAdmin && vetId) body.veterinarian_id = vetId
        }
        await onCreateEncounter(body)
      } else {
        await onSaveNote(encounter.id, notePayload)
      }
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto max-h-none w-[min(96vw,740px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <form onSubmit={e => handleSubmit(e, true, !isAmend)} className="flex max-h-[92dvh] flex-col text-sm">
        <header className="flex shrink-0 items-center gap-3 border-b px-4 py-4 sm:px-6">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <Stethoscope size={20}/>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={idPrefix + "-title"} className="text-lg font-semibold tracking-tight sm:text-xl">
                {isNew
                  ? "Nueva evolución clínica"
                  : isAmend
                    ? `Corrección de evolución (v${(existingNote?.version || 1) + 1})`
                    : "Registrar evolución clínica"}
              </h2>
              {encounter?.appointment_is_overbooking && <OverbookingBadge compact/>}
            </div>
            <p className="truncate text-xs text-slate-600">
              {patient.pet} · {patient.species} · {patient.record}
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={19}/></button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
          {isNew && (
            <div className="grid gap-3 rounded-xl border bg-slate-50 p-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor={idPrefix + "-appt"} className="block text-xs font-medium text-slate-700">
                  Origen de la atención
                </label>
                <select id={idPrefix + "-appt"} className="field" value={appointmentId}
                  onChange={e => setAppointmentId(e.target.value)}>
                  <option value="">Atención espontánea (sin turno previo)</option>
                  {openAppointments.map(a => (
                    <option key={a.id} value={a.id}>
                      Turno {shortDate(a.day)} {a.start} h · {a.vetName} · {a.reason}
                    </option>
                  ))}
                </select>
              </div>
              {!appointmentId && (
                <>
                  {isAdmin && (
                    <div>
                      <label htmlFor={idPrefix + "-vet"} className="block text-xs font-medium text-slate-700">
                        Profesional
                      </label>
                      <select id={idPrefix + "-vet"} className="field" value={vetId}
                        onChange={e => setVetId(e.target.value)}>
                        {vets.map(v => (
                          <option key={v.id} value={v.id}>
                            {v.full_name}{v.specialty ? " · " + v.specialty : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label htmlFor={idPrefix + "-room"} className="block text-xs font-medium text-slate-700">
                      Consultorio
                    </label>
                    <select id={idPrefix + "-room"} className="field" value={roomId}
                      onChange={e => setRoomId(e.target.value)}>
                      {selectableRooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                  </div>
                </>
              )}
            </div>
          )}

          {isAmend && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
              <p className="font-semibold">La versión firmada anterior (v{existingNote?.version}) se conserva intacta.</p>
              <label htmlFor={idPrefix + "-amend"} className="mt-2 block font-medium">
                Motivo de la corrección (obligatorio)
              </label>
              <input id={idPrefix + "-amend"} name="amendment_reason" required pattern=".*\S.*"
                className="field mt-1 bg-white"
                placeholder="Ej. Ajuste de peso registrado o ampliación de indicaciones."/>
            </div>
          )}

          {/* Constantes vitales */}
          <fieldset className="grid gap-3 rounded-xl border bg-slate-50 p-4 sm:grid-cols-2">
            <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Constantes vitales
            </legend>
            <div>
              <label htmlFor={idPrefix + "-weight"} className="block text-xs font-medium text-slate-700">
                Peso (kg)
              </label>
              <input id={idPrefix + "-weight"} name="weight_kg" type="number" step="0.01" min="0.01"
                defaultValue={existingNote?.weight_kg ?? patient.weight ?? ""}
                placeholder="Ej. 18.0" className="field"/>
            </div>
            <div>
              <label htmlFor={idPrefix + "-temp"} className="block text-xs font-medium text-slate-700">
                Temperatura corporal (°C)
              </label>
              <input id={idPrefix + "-temp"} name="temperature_c" type="number" step="0.1" min="25" max="45"
                defaultValue={existingNote?.temperature_c ?? ""}
                placeholder="Ej. 38.5" className="field"/>
            </div>
          </fieldset>

          <div>
            <label htmlFor={idPrefix + "-reason"} className="block font-medium">Motivo de consulta</label>
            <input id={idPrefix + "-reason"} name="reason" required pattern=".*\S.*"
              defaultValue={existingNote?.reason || encounter?.appointment_reason || selectedAppt?.reason || ""}
              placeholder="Ej. Control anual, decaimiento, vómitos, control dermatológico…"
              className="field"/>
          </div>

          <div>
            <label htmlFor={idPrefix + "-history"} className="block font-medium">Anamnesis y antecedentes</label>
            <textarea id={idPrefix + "-history"} name="history" rows={2}
              defaultValue={existingNote?.history || ""}
              placeholder="Qué refiere el cliente, evolución de síntomas, apetito, dieta, hábitos…"
              className="field resize-y"/>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={idPrefix + "-gen"} className="block font-medium">Examen físico general</label>
              <textarea id={idPrefix + "-gen"} name="general_exam" rows={3}
                defaultValue={existingNote?.general_exam || ""}
                placeholder="Estado general, mucosas, TRC, hidratación, linfonódulos, auscultación…"
                className="field resize-y"/>
            </div>
            <div>
              <label htmlFor={idPrefix + "-spec"} className="block font-medium">Examen particular</label>
              <textarea id={idPrefix + "-spec"} name="specific_exam" rows={3}
                defaultValue={existingNote?.specific_exam || ""}
                placeholder="Hallazgos por sistema: piel, oídos, cavidad oral, abdomen, locomotor…"
                className="field resize-y"/>
            </div>
          </div>

          <div>
            <label htmlFor={idPrefix + "-diag"} className="block font-medium">Diagnóstico presuntivo</label>
            <input id={idPrefix + "-diag"} name="presumptive_diagnosis"
              defaultValue={existingNote?.presumptive_diagnosis || ""}
              placeholder="Impresión diagnóstica o diferenciales"
              className="field"/>
          </div>

          <div>
            <label htmlFor={idPrefix + "-treat"} className="block font-medium">Tratamiento e indicaciones</label>
            <textarea id={idPrefix + "-treat"} name="treatment" rows={3}
              defaultValue={existingNote?.treatment || ""}
              placeholder="Medicación aplicada en consultorio, receta, dosis, pautas al cliente y próximo control…"
              className="field resize-y"/>
          </div>
        </div>

        <footer className="shrink-0 space-y-2 border-t bg-white px-4 py-3 sm:px-6">
          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="secondary" onClick={() => ref.current.close()}>Cancelar</button>
            {!isAmend && (
              <button type="button" disabled={busy} className="secondary disabled:opacity-50"
                onClick={e => handleSubmit(e, false, false)}>
                Guardar borrador
              </button>
            )}
            <button type="submit" disabled={busy} className="primary disabled:opacity-50">
              <Check size={16}/>
              {busy
                ? "Guardando…"
                : isAmend
                  ? "Firmar nueva versión"
                  : "Firmar y cerrar consulta"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  )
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
  appointments = [],
  vets = [],
  rooms = [],
  initialEncounterId = null,
  onConsumedInitialEncounter = null,
  onCreateEncounter,
  onSaveNote,
  onCloseEncounter,
}) {
  const canWrite = account?.role === "admin" || account?.role === "veterinarian"
  const [kindFilter, setKindFilter] = useState("all")
  const [query, setQuery] = useState("")
  const [modal, setModal] = useState(null)
  const [actionError, setActionError] = useState("")

  useEffect(() => {
    if (!initialEncounterId || !canWrite) return
    const target = encounters.find(e => e.id === initialEncounterId && e.kind === "consultation")
    if (!target) return
    setModal({
      mode: target.latest_note?.signed_at ? "amend" : "continue",
      encounter: target,
    })
    if (onConsumedInitialEncounter) onConsumedInitialEncounter()
  }, [initialEncounterId, encounters, canWrite, onConsumedInitialEncounter])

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

  // Turnos del paciente que todavía no tienen Encounter abierto ni están cancelados
  const usedApptIds = new Set(encounters.map(e => e.appointment_id).filter(Boolean))
  const openAppointments = appointments.filter(
    a => a.status !== "cancelled" && !a.surgeryId && !usedApptIds.has(a.id)
  )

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

        {canWrite && (
          <button type="button" disabled={!vets.length || !rooms.length}
            onClick={() => setModal({ mode: "new", encounter: null })}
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
          {canWrite && !encounters.length && (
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
              onContinue={() => setModal({ mode: "continue", encounter: enc })}
              onAmend={() => setModal({ mode: "amend", encounter: enc })}
              onClose={() => handleClose(enc.id)}
            />
          ))}
        </div>
      )}

      {modal && (
        <EvolutionModal
          mode={modal.mode}
          encounter={modal.encounter}
          patient={patient}
          account={account}
          vets={vets}
          rooms={rooms}
          openAppointments={openAppointments}
          onCreateEncounter={onCreateEncounter}
          onSaveNote={onSaveNote}
          close={() => setModal(null)}
        />
      )}
    </div>
  )
}
