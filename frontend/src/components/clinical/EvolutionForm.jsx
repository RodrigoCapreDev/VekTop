import React, { useId, useState } from "react"
import { Check, Stethoscope } from "lucide-react"
import { shortDate } from "../../data/patients"
import { authenticatedRequest as api } from "../../useSession"
import { OverbookingBadge } from "../appointments/WaitTimer"

export default function EvolutionForm({
  mode,
  encounter,
  patient,
  account,
  vets,
  rooms,
  openAppointments,
  saved,
  onEdit,
  onSaved,
  close,
}) {
  const idPrefix = useId()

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
    if (busy) return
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
      let result
      if (isNew) {
        const body = { kind: "consultation", note: notePayload }
        if (appointmentId) {
          body.appointment_id = appointmentId
        } else {
          body.pet_id = patient.id
          if (roomId) body.room_id = roomId
          if (isAdmin && vetId) body.veterinarian_id = vetId
        }
        result = await api("encounters", body)
      } else {
        result = await api("encounters/" + encounter.id + "/notes", notePayload)
      }
      onSaved(result, sign)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={e => handleSubmit(e, true, !isAmend)} onChange={onEdit}
      aria-labelledby={idPrefix + "-title"} className="min-w-0 rounded-2xl border bg-white text-sm text-slate-900 shadow-sm [&_label+.field]:mt-1.5">
      <header className="flex shrink-0 items-center gap-3 border-b px-4 py-4 sm:px-6">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
          <Stethoscope size={20}/>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id={idPrefix + "-title"} className="text-lg font-semibold tracking-tight sm:text-xl">
              {isNew
                ? "Nueva evolución clínica"
                : isAmend
                  ? `Corrección de evolución (v${(existingNote?.version || 1) + 1})`
                  : "Registrar evolución clínica"}
            </h1>
            {encounter?.appointment_is_overbooking && <OverbookingBadge compact/>}
          </div>
        </div>
        {existingNote && !existingNote.signed_at && <span className="text-xs text-teal-800">Borrador</span>}
      </header>

      <fieldset disabled={busy} className="min-w-0 space-y-4 px-4 py-5 sm:px-6">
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
              defaultValue={existingNote?.weight_kg ?? patient.reference_weight_kg ?? ""}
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
      </fieldset>

      <footer className="sticky bottom-0 z-10 space-y-2 rounded-b-2xl border-t bg-white px-4 py-3 sm:px-6">
        {saved && !error && <p role="status" className="text-sm text-teal-800">Borrador guardado</p>}
        {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="secondary" disabled={busy} onClick={close}>Cancelar</button>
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
  )
}
