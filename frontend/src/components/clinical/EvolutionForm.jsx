import React, { useId, useState } from "react"
import { Check, Stethoscope } from "lucide-react"
import { shortDate } from "../../data/patients"
import { authenticatedRequest as api } from "../../useSession"
import { OverbookingBadge } from "../appointments/WaitTimer"
import "./EvolutionForm.css"

const clinicalFields = [
  ["history", "Anamnesis y antecedentes", "Síntomas, evolución, alimentación y hábitos"],
  ["general_exam", "Examen físico general", "Estado general, mucosas, hidratación y auscultación"],
  ["specific_exam", "Examen particular", "Hallazgos por órgano o sistema"],
  ["presumptive_diagnosis", "Diagnóstico presuntivo", "Impresión diagnóstica y diferenciales"],
  ["treatment", "Tratamiento e indicaciones", "Medicación, dosis, pautas para el tutor y próximo control"],
]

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
      aria-labelledby={idPrefix + "-title"} className="min-w-0 text-sm text-slate-900 [&_label+.field]:mt-1.5">
      <header className="flex shrink-0 items-center gap-2 px-4 py-3 text-teal-700 sm:px-6">
        <div className="grid shrink-0 place-items-center">
          <Stethoscope size={20}/>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 id={idPrefix + "-title"} className="text-lg font-semibold tracking-tight">
              {isNew
                ? "Nueva evolución clínica"
                : isAmend
                  ? `Corrección de evolución (v${(existingNote?.version || 1) + 1})`
                  : "Registrar evolución clínica"}
            </h1>
            {encounter?.appointment_is_overbooking && <OverbookingBadge compact/>}
          </div>
        </div>
        {existingNote && !existingNote.signed_at && <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">Borrador</span>}
      </header>

      <fieldset disabled={busy} className="min-w-0 space-y-3 px-4 pb-4 sm:px-6">
        {isNew && (
          <div className="grid gap-3 sm:grid-cols-2">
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

        <div className="consultation-fields grid grid-cols-2 gap-3 sm:gap-x-5 md:grid-cols-[minmax(0,1fr)_9rem_10rem]">
          <label className="col-span-2 md:col-span-1">
            <span>Motivo de consulta *</span>
            <input name="reason" required pattern=".*\S.*"
              defaultValue={existingNote?.reason || encounter?.appointment_reason || selectedAppt?.reason || ""}
              placeholder="Ej. Control anual"/>
          </label>
          <label>
            <span>Peso (kg)</span>
            <input name="weight_kg" type="number" step="0.01" min="0.01"
              defaultValue={existingNote?.weight_kg ?? patient.reference_weight_kg ?? ""}
              placeholder="Ej. 18,0"/>
          </label>
          <label>
            <span>Temperatura (°C)</span>
            <input name="temperature_c" type="number" step="0.1" min="25" max="45"
              defaultValue={existingNote?.temperature_c ?? ""} placeholder="Ej. 38,5"/>
          </label>
        </div>
        <div className="consultation-fields grid gap-3 sm:gap-x-5 md:grid-cols-2">
          {clinicalFields.map(([name, title, hint]) => (
            <label key={name} className={name === "treatment" ? "md:col-span-2" : ""}>
              <span>{title}</span>
              <textarea name={name} rows={3} defaultValue={existingNote?.[name] || ""} placeholder={hint}/>
            </label>
          ))}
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
