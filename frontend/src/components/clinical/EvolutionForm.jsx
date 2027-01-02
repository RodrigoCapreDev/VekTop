import React, { useEffect, useId, useMemo, useState } from "react"
import { Check, Receipt, Stethoscope, Trash2 } from "lucide-react"
import { shortDate } from "../../data/patients"
import { ars, itemBadge, itemKindLabels, roundMoney } from "../../data/billing"
import { authenticatedRequest as api } from "../../useSession"
import { OverbookingBadge } from "../appointments/WaitTimer"
import SearchPicker from "../SearchPicker"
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
  catalogItems = [],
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

  const orderStatus = encounter?.order_status || "open"
  const canEditComanda = orderStatus === "open"
  const regularCatalog = useMemo(
    () => catalogItems.filter(it => it.kind !== "discount"),
    [catalogItems]
  )
  const catalogOptions = useMemo(
    () => regularCatalog.map(it => {
      const [badgeLabel] = itemBadge(it)
      return {
        id: it.id,
        title: it.name,
        detail: `${badgeLabel} · ${it.code} · ${ars(it.current_price)}`,
        keywords: [it.code, badgeLabel, itemKindLabels[it.kind]?.[0] || it.kind].filter(Boolean).join(" "),
      }
    }),
    [regularCatalog]
  )

  const [comandaLines, setComandaLines] = useState(() =>
    (encounter?.order_lines || [])
      .filter(l => !l.is_discount && l.item_kind !== "discount")
      .map(l => ({
        key: l.id,
        id: l.id,
        item_id: l.item_id,
        item_code: l.item_code,
        item_kind: l.item_kind,
        item_category: l.item_category,
        description: l.description,
        quantity: String(Number(l.quantity)),
        unit_price: String(l.unit_price),
      }))
  )
  const [comandaTouched, setComandaTouched] = useState(false)

  useEffect(() => {
    if (comandaTouched || !encounter?.order_lines) return
    setComandaLines(
      encounter.order_lines
        .filter(l => !l.is_discount && l.item_kind !== "discount")
        .map(l => ({
          key: l.id,
          id: l.id,
          item_id: l.item_id,
          item_code: l.item_code,
          item_kind: l.item_kind,
          item_category: l.item_category,
          description: l.description,
          quantity: String(Number(l.quantity)),
          unit_price: String(l.unit_price),
        }))
    )
  }, [encounter?.order_lines, comandaTouched])

  const comandaTotal = useMemo(
    () => comandaLines.reduce(
      (sum, l) => roundMoney(sum + Math.max(0, roundMoney(Number(l.quantity || 0) * Number(l.unit_price || 0)))),
      0
    ),
    [comandaLines]
  )

  function addComandaItem(itemId) {
    if (!itemId) return
    const found = regularCatalog.find(i => i.id === itemId)
    if (!found) return
    setComandaTouched(true)
    onEdit()
    setComandaLines(rows => {
      const idx = rows.findIndex(r => r.item_id === itemId)
      if (idx >= 0) {
        return rows.map((r, i) => i === idx
          ? { ...r, quantity: String(roundMoney(Number(r.quantity || 0) + 1)) }
          : r
        )
      }
      return [
        ...rows,
        {
          key: `cmd-${Date.now()}-${Math.random()}`,
          id: null,
          item_id: found.id,
          item_code: found.code,
          item_kind: found.kind,
          item_category: found.category,
          description: found.name,
          quantity: "1",
          unit_price: String(found.current_price),
        },
      ]
    })
  }

  function updateComandaQty(key, nextQty) {
    setComandaTouched(true)
    onEdit()
    setComandaLines(rows => rows.map(r => (r.key === key ? { ...r, quantity: nextQty } : r)))
  }

  function removeComandaLine(key) {
    setComandaTouched(true)
    onEdit()
    setComandaLines(rows => rows.filter(r => r.key !== key))
  }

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

    const shouldSyncComanda = canEditComanda && (comandaTouched || (!isAmend && comandaLines.length > 0))
    const serializedOrderLines = shouldSyncComanda
      ? comandaLines
          .filter(l => l.item_id && Number(l.quantity) > 0)
          .map(l => ({
            id: l.id || undefined,
            item_id: l.item_id,
            quantity: l.quantity,
            description: l.description,
          }))
      : undefined
    if (serializedOrderLines !== undefined) {
      notePayload.order_lines = serializedOrderLines
    }

    try {
      let result
      if (isNew) {
        const body = { kind: "consultation", note: notePayload }
        if (serializedOrderLines !== undefined) body.order_lines = serializedOrderLines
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
      setComandaTouched(false)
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
      <header className="flex shrink-0 items-center gap-2 py-3 text-teal-700">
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

      <fieldset disabled={busy} className="min-w-0 space-y-3 pb-4">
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

        {/* Comanda para caja (consumos de la consulta) */}
        <section aria-labelledby={idPrefix + "-comanda-title"} className="mt-2 space-y-3 rounded-xl border bg-white p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex shrink-0 items-center gap-2">
              <Receipt size={17} className="text-teal-700"/>
              <h2 id={idPrefix + "-comanda-title"} className="text-sm font-semibold text-slate-900">
                Comanda para caja
              </h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                {canEditComanda ? comandaLines.length : (encounter?.order_lines?.length || 0)}
              </span>
              {!canEditComanda && (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
                  {orderStatus === "closed" ? "Ya facturada" : "Anulada"}
                </span>
              )}
            </div>

            {canEditComanda && !!regularCatalog.length && (
              <div className="min-w-60 flex-1">
                <SearchPicker
                  id={idPrefix + "-comanda-picker"}
                  label="Agregar ítem a la comanda"
                  placeholder="Buscar consulta, vacuna, maniobra, laboratorio o medicamento…"
                  options={catalogOptions}
                  value=""
                  onChange={addComandaItem}
                />
              </div>
            )}
          </div>

          {canEditComanda ? (
            <>
              <div tabIndex={0} role="region" aria-label="Consumos de la consulta para caja"
                className="overflow-x-auto rounded-xl border">
                <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                    <tr className="border-b">
                      <th scope="col" className="px-3 py-2">Ítem</th>
                      <th scope="col" className="px-3 py-2">Rubro</th>
                      <th scope="col" className="px-3 py-2 text-right">Cant.</th>
                      <th scope="col" className="px-3 py-2 text-right">P. ref.</th>
                      <th scope="col" className="px-3 py-2 text-right">Subtotal</th>
                      <th scope="col" className="px-2 py-2 text-right"><span className="sr-only">Quitar</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {comandaLines.map(line => {
                      const sub = roundMoney(Number(line.quantity || 0) * Number(line.unit_price || 0))
                      const [kLabel, kBadge] = itemBadge(line)
                      return (
                        <tr key={line.key} className="hover:bg-slate-50/50">
                          <th scope="row" className="px-3 py-1.5 font-normal">
                            <p className="font-medium text-slate-900">{line.description}</p>
                            {line.item_code && <p className="font-mono text-[11px] text-slate-500">{line.item_code}</p>}
                          </th>
                          <td className="whitespace-nowrap px-3 py-1.5">
                            <span className={"inline-block rounded-full px-2 py-0.5 text-[11px] font-medium " + kBadge}>
                              {kLabel}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-right">
                            <input
                              aria-label={"Cantidad de " + line.description}
                              type="number"
                              step="0.001"
                              min="0.001"
                              required
                              className="field ml-auto h-8 w-16 px-2 py-1 text-right text-xs tabular-nums"
                              value={line.quantity}
                              onChange={e => updateComandaQty(line.key, e.target.value)}
                            />
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums text-slate-600">
                            {ars(line.unit_price)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 text-right font-semibold tabular-nums text-slate-900">
                            {ars(sub)}
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <button type="button" aria-label={"Quitar " + line.description}
                              onClick={() => removeComandaLine(line.key)}
                              className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700">
                              <Trash2 size={14}/>
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                    {!comandaLines.length && (
                      <tr>
                        <td colSpan={6} className="px-4 py-4 text-center text-slate-500">
                          {regularCatalog.length
                            ? "Opcional: cargá acá la consulta, vacunas o insumos aplicados para que recepción ya tenga la comanda lista al salir."
                            : "Todavía no hay ítems en el catálogo para cargar en la comanda."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>Recepción puede sumar productos de mostrador o aplicar descuentos al facturar.</span>
                {comandaLines.length > 0 && (
                  <span className="font-semibold text-slate-900 tabular-nums">
                    Estimado en comanda: {ars(comandaTotal)}
                  </span>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-600">
              Esta comanda ya fue {orderStatus === "closed" ? "cerrada y facturada" : "anulada"} en caja
              {encounter?.order_lines?.length
                ? ` (${encounter.order_lines.map(l => `${Number(l.quantity)}× ${l.description}`).join(" · ")})`
                : ""}. Podés firmar correcciones clínicas sin modificar la facturación.
            </p>
          )}
        </section>
      </fieldset>

      <footer className="sticky bottom-0 z-10 -mb-4 space-y-2 border-t bg-white py-3">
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
