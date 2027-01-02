import { authenticatedRequest as api } from "../../useSession"
import DateTimeField from "../DateTimeField"
import React, { useEffect, useId, useRef, useState } from "react"
import { Link } from "react-router-dom"
import {
  ArrowUpRight, CalendarDays, Check, CheckCircle2, Clock3, DoorOpen,
  FileText, MessageCircle, Play, Plus, Receipt, ShieldCheck,
  Stethoscope, TriangleAlert, Wallet, X,
} from "lucide-react"
import { formatDay } from "../../data/mockData"
import { itemBadge } from "../../data/billing"

const surgeryStates = {
  planned: ["Planificada", "bg-amber-100 text-amber-900"],
  in_progress: ["En curso", "bg-sky-100 text-sky-900"],
  completed: ["Finalizada", "bg-emerald-100 text-emerald-800"],
  cancelled: ["Cancelada", "bg-red-100 text-red-800"],
}

const preopStates = {
  pending: ["Pendiente", "bg-amber-100 text-amber-900"],
  fit: ["Apto", "bg-emerald-100 text-emerald-800"],
  unfit: ["No apto", "bg-red-100 text-red-800"],
}

const estimateStates = {
  draft: ["Borrador", "bg-slate-100 text-slate-700"],
  issued: ["Emitido", "bg-amber-100 text-amber-900"],
  accepted: ["Aceptado", "bg-emerald-100 text-emerald-800"],
  rejected: ["Rechazado", "bg-red-100 text-red-800"],
  expired: ["Vencido", "bg-slate-200 text-slate-600"],
}

const ars = value => new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
}).format(Number(value || 0))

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

export default function SurgeryModal({
  surgery,
  account,
  vets,
  items,
  onUpdate,
  onAddPreOp,
  onCreateEstimate,
  onUpdateEstimate,
  onAddDeposit,
  onSignReport,
  close,
}) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const isAdmin = account.role === "admin"
  const isVet = account.role === "veterinarian"
  const canManageAdmin = !isVet
  const canEvaluate = isAdmin || isVet
  const canActOnThis = isAdmin || account.role === "receptionist" || account.veterinarian_id === surgery.veterinarian_id
  const closed = ["completed", "cancelled"].includes(surgery.status)

  const [tab, setTab] = useState(surgery.status === "in_progress" || surgery.status === "completed" ? "report" : "preop")
  const [instructions, setInstructions] = useState(surgery.instructions || "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  // Budget form state
  const [estLines, setEstLines] = useState(() => [{
    item_id: "",
    description: surgery.surgery_type_name,
    quantity: "1",
    unit_price: "",
  }])
  const [depositRequired, setDepositRequired] = useState("0")
  const [validUntil, setValidUntil] = useState("")
  const [estStatus, setEstStatus] = useState("issued")

  useEffect(() => {
    setInstructions(surgery.instructions || "")
  }, [surgery.instructions])

  const [statusLabel, statusBadge] = surgeryStates[surgery.status]
  const preop = surgery.latest_preop
  const acceptedEst = surgery.accepted_estimate
  const latestEst = surgery.latest_estimate
  const readiness = surgery.readiness || {}
  const instructionsDirty = instructions.trim() !== (surgery.instructions || "").trim()

  async function runAction(fn, okMsg = "") {
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await fn()
      if (okMsg) setNotice(okMsg)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const regularItems = (items || []).filter(i => i.kind !== "discount")

  function selectCatalogItem(index, itemId) {
    const found = regularItems.find(i => i.id === itemId)
    setEstLines(rows => rows.map((row, idx) => idx === index ? {
      ...row,
      item_id: itemId,
      description: found ? found.name : row.description,
      unit_price: found ? String(found.current_price) : row.unit_price,
    } : row))
  }

  async function submitPreOp(e) {
    e.preventDefault()
    const form = e.currentTarget
    const values = Object.fromEntries(new FormData(form))
    await runAction(async () => {
      const body = { result: values.result, findings: values.findings.trim() }
      if (isAdmin && values.veterinarian_id) body.veterinarian_id = values.veterinarian_id
      await onAddPreOp(surgery.id, body)
      form.reset()
    }, "Evaluación prequirúrgica registrada.")
  }

  async function submitEstimate(e) {
    e.preventDefault()
    const lines = estLines
      .filter(l => l.description.trim() && l.unit_price !== "")
      .map(l => ({
        item_id: l.item_id || null,
        description: l.description.trim(),
        quantity: l.quantity || "1",
        unit_price: l.unit_price,
      }))
    if (!lines.length) {
      setError("Agregá al menos un concepto con importe.")
      return
    }
    await runAction(async () => {
      await onCreateEstimate(surgery.id, {
        status: estStatus,
        deposit_required: depositRequired || "0",
        valid_until: validUntil || null,
        lines,
      })
      setEstLines([{ item_id: "", description: surgery.surgery_type_name, quantity: "1", unit_price: "" }])
      setDepositRequired("0")
      setValidUntil("")
    }, "Presupuesto registrado.")
  }

  async function submitDeposit(e) {
    e.preventDefault()
    const form = e.currentTarget
    const values = Object.fromEntries(new FormData(form))
    await runAction(async () => {
      await onAddDeposit(surgery.id, {
        cash_session_id: values.cash_session_id || undefined,
        amount: values.amount,
        method: values.method.trim(),
        reference: (values.reference || "").trim(),
      })
      form.reset()
    }, "Seña registrada.")
  }

  async function submitReport(e) {
    e.preventDefault()
    const form = e.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const startedIso = `${values.report_day}T${values.started_time}:00-03:00`
    const endedIso = `${values.report_day}T${values.ended_time}:00-03:00`
    await runAction(async () => {
      const body = {
        started_at: startedIso,
        ended_at: endedIso,
        outcome: values.outcome.trim(),
        complications: (values.complications || "").trim(),
        aftercare: (values.aftercare || "").trim(),
        amendment_reason: (values.amendment_reason || "").trim(),
      }
      if (isAdmin && values.surgeon_id) body.surgeon_id = values.surgeon_id
      await onSignReport(surgery.id, body)
      form.reset()
    }, "Parte quirúrgico firmado.")
  }

  const tabs = [
    ["preop", "Prequirúrgico", Stethoscope],
    ["estimate", "Presupuesto", Receipt],
    ["deposit", "Seña", Wallet],
    ["report", "Parte quirúrgico", FileText],
  ]

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto max-h-none w-[min(96vw,780px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <div className="flex max-h-[92dvh] flex-col text-sm">
        <header className="flex shrink-0 items-start gap-3 border-b px-4 py-4 sm:px-6">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <Stethoscope size={22}/>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                {surgery.surgery_type_code}
              </span>
              <h2 id={idPrefix + "-title"} className="truncate text-lg font-semibold tracking-tight sm:text-xl">
                {surgery.surgery_type_name}
              </h2>
              <span className={"rounded-full px-2.5 py-0.5 text-xs font-medium " + statusBadge}>
                {statusLabel}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              <Link to={"/pacientes/" + surgery.pet_id} onClick={() => ref.current.close()}
                className="font-semibold text-teal-700 hover:underline">
                {surgery.pet_name}
              </Link>
              {" · "}{[surgery.species, surgery.breed, "Edad a la cirugía: " + surgery.age_at_surgery].filter(Boolean).join(" · ")}
              {" · "}{surgery.record_number}
            </p>
          </div>
          <button type="button" aria-label="Cerrar"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={19}/></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
          {/* Resumen principal */}
          <div className="grid gap-4 rounded-xl border bg-slate-50 p-4 sm:grid-cols-3">
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500">Programación</p>
              <p className="flex items-center gap-1.5 font-semibold first-letter:uppercase">
                <CalendarDays size={15} className="text-teal-700"/>{formatDay(surgery.day)}
              </p>
              <p className="flex items-center gap-1.5 text-xs tabular-nums text-slate-600">
                <Clock3 size={14}/>{surgery.start_local}–{surgery.end_local} h
              </p>
              <p className="flex items-center gap-1.5 text-xs text-slate-600">
                <DoorOpen size={14}/>{surgery.room_name}
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500">Cirujano</p>
              <p className="font-semibold text-slate-900">{surgery.veterinarian_name}</p>
              <p className="text-xs text-teal-700">{surgery.veterinarian_specialty || "Sin especialidad"}</p>
              {surgery.alert && (
                <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs text-amber-900">
                  <TriangleAlert size={12}/>{surgery.alert}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-500">Cliente responsable</p>
              <Link to={"/clientes/" + surgery.owner_id} onClick={() => ref.current.close()}
                className="block font-semibold text-teal-800 hover:underline">
                {surgery.owner_name}
              </Link>
              {surgery.owner_phone && (
                <a href={"https://wa.me/" + surgery.owner_phone.replace(/\D/g, "")} target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-teal-700 hover:underline">
                  <MessageCircle size={13}/>{surgery.owner_phone}
                </a>
              )}
              <Link to={"/pacientes/" + surgery.pet_id} onClick={() => ref.current.close()}
                className="flex items-center gap-1 pt-1 text-xs font-medium text-teal-700 hover:underline">
                Abrir ficha clínica <ArrowUpRight size={13}/>
              </Link>
            </div>
          </div>

          {/* 4 indicadores independientes de preparación */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <button type="button" onClick={() => setTab("preop")}
              className={`rounded-xl border p-3 text-left transition hover:border-teal-400 ${
                readiness.preop_fit ? "border-emerald-200 bg-emerald-50/70" : "bg-white"
              }`}>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">1. Prequirúrgico</p>
              <p className="mt-1 font-semibold text-slate-900">
                {preop ? preopStates[preop.result][0] : "Sin evaluar"}
              </p>
              <p className="truncate text-[11px] text-slate-600">
                {preop ? preop.veterinarian_name : "Requiere apto médico"}
              </p>
            </button>

            <button type="button" onClick={() => setTab("estimate")}
              className={`rounded-xl border p-3 text-left transition hover:border-teal-400 ${
                readiness.estimate_accepted ? "border-emerald-200 bg-emerald-50/70" : "bg-white"
              }`}>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">2. Presupuesto</p>
              <p className="mt-1 font-semibold text-slate-900">
                {acceptedEst ? "Aceptado · v" + acceptedEst.version : latestEst ? estimateStates[latestEst.status][0] : "Sin cargar"}
              </p>
              <p className="truncate text-[11px] text-slate-600">
                {acceptedEst ? ars(acceptedEst.total) : latestEst ? ars(latestEst.total) : "Emitir presupuesto"}
              </p>
            </button>

            <button type="button" onClick={() => setTab("deposit")}
              className={`rounded-xl border p-3 text-left transition hover:border-teal-400 ${
                readiness.deposit_covered ? "border-emerald-200 bg-emerald-50/70" : "bg-white"
              }`}>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">3. Seña neta</p>
              <p className="mt-1 font-semibold tabular-nums text-slate-900">
                {ars(surgery.deposit_net)}
              </p>
              <p className="truncate text-[11px] text-slate-600">
                {readiness.deposit_covered
                  ? "Cubierta (req. " + ars(surgery.deposit_required) + ")"
                  : "Requerida: " + ars(surgery.deposit_required)}
              </p>
            </button>

            <div className={`rounded-xl border p-3 ${
              readiness.confirmed ? "border-emerald-200 bg-emerald-50/70" : "bg-white"
            }`}>
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">4. Confirmación</p>
              <p className="mt-1 font-semibold text-slate-900">
                {readiness.confirmed ? "Confirmada" : "Pendiente"}
              </p>
              {readiness.confirmed ? (
                <p className="truncate text-[11px] text-slate-600" title={formatDateTime(surgery.confirmed_at)}>
                  {surgery.confirmed_by_name}
                </p>
              ) : canManageAdmin && surgery.status === "planned" ? (
                <button type="button" disabled={busy}
                  onClick={() => runAction(() => onUpdate(surgery.id, { confirm: true }), "Cirugía confirmada operativamente.")}
                  className="mt-1 text-xs font-semibold text-teal-700 hover:underline">
                  Confirmar ahora →
                </button>
              ) : (
                <p className="text-[11px] text-slate-600">Validación operativa</p>
              )}
            </div>
          </div>

          {/* Indicaciones preoperatorias */}
          <div className="space-y-2 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={idPrefix + "-inst"} className="font-semibold">Indicaciones preoperatorias</label>
              {!closed && instructionsDirty && (
                <button type="button" disabled={busy} className="secondary py-1 text-xs"
                  onClick={() => runAction(() => onUpdate(surgery.id, { instructions }), "Indicaciones guardadas.")}>
                  <Check size={14}/>Guardar indicaciones
                </button>
              )}
            </div>
            <textarea id={idPrefix + "-inst"} rows={2} readOnly={closed}
              className="field resize-y" value={instructions}
              onChange={e => setInstructions(e.target.value)}
              placeholder="Ej. Ayuno sólido de 12 h y líquido de 4 h."/>
          </div>

          {/* Pestañas del circuito quirúrgico */}
          <div className="flex flex-wrap gap-2 border-b">
            {tabs.map(([key, label, Icon]) => (
              <button key={key} type="button" aria-pressed={tab === key}
                onClick={() => { setTab(key); setError(""); setNotice("") }}
                className="flex items-center gap-1.5 border-b-2 border-transparent px-2 pb-2.5 text-xs font-semibold text-slate-600 aria-pressed:border-teal-700 aria-pressed:text-teal-800 sm:text-sm">
                <Icon size={15}/>{label}
              </button>
            ))}
          </div>

          {/* TAB 1: PREQUIRÚRGICO */}
          {tab === "preop" && (
            <div className="space-y-4">
              {!surgery.preops.length ? (
                <p className="rounded-lg border bg-slate-50 p-4 text-xs text-slate-600">
                  Todavía no hay evaluaciones prequirúrgicas registradas.
                </p>
              ) : (
                <div className="space-y-2">
                  {surgery.preops.map(p => (
                    <article key={p.id} className="rounded-lg border p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-900">{p.veterinarian_name}</span>
                          {p.veterinarian_specialty && <span className="ml-1.5 text-teal-700">· {p.veterinarian_specialty}</span>}
                        </div>
                        <div className="flex items-center gap-2">
                          <time className="text-slate-500">{formatDateTime(p.evaluated_at)}</time>
                          <span className={"rounded-full px-2 py-0.5 font-medium " + preopStates[p.result][1]}>
                            {preopStates[p.result][0]}
                          </span>
                        </div>
                      </div>
                      <p className="mt-2 text-slate-700">{p.findings}</p>
                    </article>
                  ))}
                </div>
              )}

              {canEvaluate && !closed && (
                <form onSubmit={submitPreOp} className="grid gap-3 rounded-xl border bg-slate-50 p-4">
                  <h3 className="font-semibold">Registrar evaluación prequirúrgica</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {isAdmin && (
                      <div>
                        <label htmlFor={idPrefix + "-preop-vet"} className="block text-xs font-medium">Evaluador</label>
                        <select id={idPrefix + "-preop-vet"} name="veterinarian_id" className="field" defaultValue={surgery.veterinarian_id}>
                          {vets.map(v => <option key={v.id} value={v.id}>{v.full_name}{v.specialty ? " · " + v.specialty : ""}</option>)}
                        </select>
                      </div>
                    )}
                    <div>
                      <label htmlFor={idPrefix + "-preop-res"} className="block text-xs font-medium">Resultado</label>
                      <select id={idPrefix + "-preop-res"} name="result" className="field" defaultValue="fit">
                        <option value="fit">Apto</option>
                        <option value="pending">Pendiente</option>
                        <option value="unfit">No apto</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor={idPrefix + "-preop-find"} className="block text-xs font-medium">Hallazgos y estudios</label>
                    <textarea id={idPrefix + "-preop-find"} name="findings" required rows={2}
                      className="field resize-y" placeholder="Ej. Laboratorio, auscultación y ECG dentro de parámetros normales."/>
                  </div>
                  <div className="flex justify-end">
                    <button type="submit" disabled={busy} className="primary disabled:opacity-50">
                      <Check size={15}/>Registrar evaluación
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 2: PRESUPUESTO */}
          {tab === "estimate" && (
            <div className="space-y-4">
              {!surgery.estimates.length ? (
                <p className="rounded-lg border bg-slate-50 p-4 text-xs text-slate-600">
                  Todavía no se emitieron presupuestos para esta cirugía.
                </p>
              ) : (
                <div className="space-y-3">
                  {surgery.estimates.map(est => (
                    <article key={est.id} className="space-y-2.5 rounded-xl border p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <strong className="text-sm">Versión {est.version}</strong>
                          <span className={"rounded-full px-2 py-0.5 font-medium " + estimateStates[est.status][1]}>
                            {estimateStates[est.status][0]}
                          </span>
                          {est.valid_until && <span className="text-slate-500">Vence: {est.valid_until}</span>}
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-semibold tabular-nums text-slate-900">{ars(est.total)}</p>
                          <p className="text-slate-500">Seña requerida: {ars(est.deposit_required)}</p>
                        </div>
                      </div>
                      <div className="divide-y rounded-lg border bg-slate-50">
                        {est.lines.map(l => (
                          <div key={l.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                            <span>{l.description} × {Number(l.quantity)}</span>
                            <span className="tabular-nums font-medium">{ars(l.subtotal)}</span>
                          </div>
                        ))}
                      </div>
                      {canManageAdmin && !closed && ["draft", "issued"].includes(est.status) && (
                        <div className="flex flex-wrap justify-end gap-2 pt-1">
                          {est.status === "draft" && (
                            <button type="button" disabled={busy} className="secondary py-1 text-xs"
                              onClick={() => runAction(() => onUpdateEstimate(surgery.id, est.id, "issued"), "Presupuesto emitido.")}>
                              Emitir
                            </button>
                          )}
                          <button type="button" disabled={busy} className="secondary py-1 text-xs text-red-700"
                            onClick={() => runAction(() => onUpdateEstimate(surgery.id, est.id, "rejected"), "Presupuesto rechazado.")}>
                            Rechazar
                          </button>
                          <button type="button" disabled={busy} className="primary py-1 text-xs"
                            onClick={() => runAction(() => onUpdateEstimate(surgery.id, est.id, "accepted"), "Presupuesto aceptado.")}>
                            <Check size={14}/>Marcar aceptado
                          </button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}

              {canManageAdmin && !closed && !acceptedEst && (
                <form onSubmit={submitEstimate} className="space-y-3 rounded-xl border bg-slate-50 p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">Nuevo presupuesto (ARS)</h3>
                    <button type="button" className="text-xs font-medium text-teal-700 hover:underline"
                      onClick={() => setEstLines(rows => [...rows, { item_id: "", description: "", quantity: "1", unit_price: "" }])}>
                      + Agregar línea
                    </button>
                  </div>
                  {estLines.map((line, idx) => (
                    <div key={idx} className="grid gap-2 rounded-lg border bg-white p-3 sm:grid-cols-[1fr_1.4fr_72px_110px]">
                      <div>
                        <label htmlFor={`${idPrefix}-cat-${idx}`} className="block text-[11px] font-medium text-slate-600">Catálogo</label>
                        <select id={`${idPrefix}-cat-${idx}`} className="field py-1.5 text-xs" value={line.item_id}
                          onChange={e => selectCatalogItem(idx, e.target.value)}>
                          <option value="">Manual</option>
                          {regularItems.map(it => (
                            <option key={it.id} value={it.id}>
                              {itemBadge(it)[0]} · {it.name} ({ars(it.current_price)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor={`${idPrefix}-desc-${idx}`} className="block text-[11px] font-medium text-slate-600">Descripción</label>
                        <input id={`${idPrefix}-desc-${idx}`} required className="field py-1.5 text-xs"
                          value={line.description}
                          onChange={e => setEstLines(rows => rows.map((r, i) => i === idx ? { ...r, description: e.target.value } : r))}/>
                      </div>
                      <div>
                        <label htmlFor={`${idPrefix}-qty-${idx}`} className="block text-[11px] font-medium text-slate-600">Cant.</label>
                        <input id={`${idPrefix}-qty-${idx}`} required type="number" step="0.001" min="0.001"
                          className="field py-1.5 text-xs" value={line.quantity}
                          onChange={e => setEstLines(rows => rows.map((r, i) => i === idx ? { ...r, quantity: e.target.value } : r))}/>
                      </div>
                      <div>
                        <label htmlFor={`${idPrefix}-price-${idx}`} className="block text-[11px] font-medium text-slate-600">Precio unit.</label>
                        <input id={`${idPrefix}-price-${idx}`} required type="number" step="0.01" min="0"
                          className="field py-1.5 text-xs" value={line.unit_price}
                          onChange={e => setEstLines(rows => rows.map((r, i) => i === idx ? { ...r, unit_price: e.target.value } : r))}/>
                      </div>
                    </div>
                  ))}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor={idPrefix + "-dep-req"} className="block text-xs font-medium">Seña requerida (ARS)</label>
                      <input id={idPrefix + "-dep-req"} type="number" step="0.01" min="0" className="field"
                        value={depositRequired} onChange={e => setDepositRequired(e.target.value)}/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-valid"} className="block text-xs font-medium">Válido hasta</label>
                      <DateTimeField id={idPrefix + "-valid"} type="date" className="field"
                        value={validUntil} onChange={e => setValidUntil(e.target.value)}/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-est-st"} className="block text-xs font-medium">Estado inicial</label>
                      <select id={idPrefix + "-est-st"} className="field" value={estStatus} onChange={e => setEstStatus(e.target.value)}>
                        <option value="issued">Emitido</option>
                        <option value="accepted">Aceptado</option>
                        <option value="draft">Borrador</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button type="submit" disabled={busy} className="primary disabled:opacity-50">
                      <Plus size={15}/>Guardar presupuesto
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 3: SEÑA */}
          {tab === "deposit" && (
            <div className="space-y-4">
              <div className="grid gap-2 rounded-xl border bg-slate-50 p-4 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-slate-500">Seña requerida</p>
                  <p className="text-base font-semibold tabular-nums">{ars(surgery.deposit_required)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Seña neta recibida</p>
                  <p className="text-base font-semibold tabular-nums text-teal-800">{ars(surgery.deposit_net)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Estado de seña</p>
                  <p className={`text-base font-semibold ${readiness.deposit_covered ? "text-emerald-700" : "text-amber-800"}`}>
                    {readiness.deposit_covered ? "Cubierta" : "Pendiente"}
                  </p>
                </div>
              </div>

              {!!surgery.deposits.length && (
                <div className="divide-y rounded-lg border text-xs">
                  {surgery.deposits.map(d => (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                      <div>
                        <span className="font-semibold">{d.method}</span>
                        {d.reference && <span className="ml-2 text-slate-500">Ref: {d.reference}</span>}
                        <p className="text-slate-500">{formatDateTime(d.paid_at)} · Cobró {d.received_by_name}</p>
                      </div>
                      <strong className="text-sm tabular-nums text-slate-900">{ars(d.amount)}</strong>
                    </div>
                  ))}
                </div>
              )}

              {canManageAdmin && !closed && (
                acceptedEst ? (
                  <form onSubmit={submitDeposit} className="grid gap-3 rounded-xl border bg-slate-50 p-4 sm:grid-cols-3 sm:items-end">
                    <DepositCashSelector/>
                    <div>
                      <label htmlFor={idPrefix + "-dep-amt"} className="block text-xs font-medium">Monto (ARS)</label>
                      <input id={idPrefix + "-dep-amt"} name="amount" required type="number" step="0.01" min="0.01"
                        defaultValue={Math.max(0, Number(surgery.deposit_required) - Number(surgery.deposit_net)) || ""}
                        className="field"/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-dep-method"} className="block text-xs font-medium">Medio de pago</label>
                      <select id={idPrefix + "-dep-method"} name="method" className="field" defaultValue="Transferencia">
                        <option>Transferencia</option>
                        <option>Efectivo</option>
                        <option>Débito</option>
                        <option>Crédito</option>
                        <option>Mercado Pago</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-dep-ref"} className="block text-xs font-medium">Comprobante / Ref.</label>
                      <input id={idPrefix + "-dep-ref"} name="reference" className="field" placeholder="TRF-1234"/>
                    </div>
                    <div className="sm:col-span-3 flex justify-end">
                      <button type="submit" disabled={busy} className="primary disabled:opacity-50">
                        <Wallet size={15}/>Registrar seña
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    Para registrar una seña primero tiene que haber un <strong>presupuesto aceptado</strong>.
                  </p>
                )
              )}
            </div>
          )}

          {/* TAB 4: PARTE QUIRÚRGICO */}
          {tab === "report" && (
            <div className="space-y-4">
              {!surgery.reports.length ? (
                <p className="rounded-lg border bg-slate-50 p-4 text-xs text-slate-600">
                  Todavía no hay un parte quirúrgico firmado. Se firma una vez iniciada la cirugía y es obligatorio antes de cerrarla.
                </p>
              ) : (
                <div className="space-y-3">
                  {surgery.reports.map(r => (
                    <article key={r.id} className="space-y-2 rounded-xl border p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="rounded bg-teal-100 px-2 py-0.5 font-semibold text-teal-800">Parte v{r.version}</span>
                          <span className="ml-2 font-semibold text-slate-900">{r.surgeon_name}</span>
                          {r.surgeon_specialty && <span className="ml-1.5 text-teal-700">· {r.surgeon_specialty}</span>}
                        </div>
                        <time className="text-slate-500">Firmado: {formatDateTime(r.signed_at)}</time>
                      </div>
                      <p className="text-slate-600">
                        <strong>Horario real:</strong> {formatDateTime(r.started_at)} → {formatDateTime(r.ended_at)}
                      </p>
                      <p><strong>Resultado:</strong> {r.outcome}</p>
                      {r.complications && <p><strong>Complicaciones:</strong> {r.complications}</p>}
                      {r.aftercare && <p><strong>Indicaciones postoperatorias:</strong> {r.aftercare}</p>}
                      {r.amendment_reason && (
                        <p className="rounded bg-amber-50 px-2.5 py-1 text-amber-900">
                          <strong>Motivo de enmienda:</strong> {r.amendment_reason}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}

              {canEvaluate && ["in_progress", "completed"].includes(surgery.status) && (
                <form onSubmit={submitReport} className="grid gap-3 rounded-xl border bg-slate-50 p-4">
                  <h3 className="font-semibold">
                    {surgery.reports.length ? "Registrar nueva versión (enmienda) del parte" : "Firmar parte quirúrgico"}
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-4">
                    {isAdmin && (
                      <div className="sm:col-span-4">
                        <label htmlFor={idPrefix + "-rep-surg"} className="block text-xs font-medium">Cirujano efectivo</label>
                        <select id={idPrefix + "-rep-surg"} name="surgeon_id" className="field" defaultValue={surgery.veterinarian_id}>
                          {vets.map(v => <option key={v.id} value={v.id}>{v.full_name}{v.specialty ? " · " + v.specialty : ""}</option>)}
                        </select>
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <label htmlFor={idPrefix + "-rep-day"} className="block text-xs font-medium">Fecha real</label>
                      <DateTimeField id={idPrefix + "-rep-day"} name="report_day" required type="date" defaultValue={surgery.day} className="field"/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-rep-st"} className="block text-xs font-medium">Inicio real</label>
                      <DateTimeField id={idPrefix + "-rep-st"} name="started_time" required type="time" defaultValue={surgery.start_local} className="field"/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-rep-en"} className="block text-xs font-medium">Fin real</label>
                      <DateTimeField id={idPrefix + "-rep-en"} name="ended_time" required type="time" defaultValue={surgery.end_local} className="field"/>
                    </div>
                  </div>
                  <div>
                    <label htmlFor={idPrefix + "-rep-out"} className="block text-xs font-medium">Resultado quirúrgico</label>
                    <textarea id={idPrefix + "-rep-out"} name="outcome" required rows={2} className="field resize-y"
                      placeholder="Procedimiento realizado, técnica y evolución anestésica."/>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={idPrefix + "-rep-comp"} className="block text-xs font-medium">Complicaciones</label>
                      <textarea id={idPrefix + "-rep-comp"} name="complications" rows={2} className="field resize-y"
                        placeholder="Sin complicaciones intraoperatorias."/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-rep-after"} className="block text-xs font-medium">Indicaciones posteriores</label>
                      <textarea id={idPrefix + "-rep-after"} name="aftercare" rows={2} className="field resize-y"
                        placeholder="Analgesia, antibióticos, collar isabelino y retiro de puntos."/>
                    </div>
                  </div>
                  {!!surgery.reports.length && (
                    <div>
                      <label htmlFor={idPrefix + "-rep-amend"} className="block text-xs font-medium">Motivo de corrección (obligatorio)</label>
                      <input id={idPrefix + "-rep-amend"} name="amendment_reason" required className="field"
                        placeholder="Motivo por el que se emite esta versión adicional."/>
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button type="submit" disabled={busy} className="primary disabled:opacity-50">
                      <FileText size={15}/>Firmar parte
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>

        <footer className="shrink-0 space-y-2 border-t bg-white px-4 py-3 sm:px-6">
          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          {notice && <p role="status" className="text-xs font-medium text-teal-800">{notice}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {canManageAdmin && surgery.status === "planned" && (
              <button type="button" disabled={busy} className="secondary text-red-700"
                onClick={() => {
                  const extra = Number(surgery.deposit_net) > 0
                    ? ` Recordá revisar manualmente la devolución de la seña (${ars(surgery.deposit_net)}).`
                    : ""
                  if (window.confirm(`¿Cancelar la cirugía de ${surgery.pet_name}? Se liberará el quirófano.${extra}`)) {
                    runAction(() => onUpdate(surgery.id, { status: "cancelled" }), "Cirugía cancelada.")
                  }
                }}>
                Cancelar cirugía
              </button>
            )}
            <div className="ml-auto flex flex-wrap gap-2">
              <button type="button" className="secondary" onClick={() => ref.current.close()}>Cerrar</button>
              {canManageAdmin && surgery.status === "planned" && !surgery.confirmed_at && (
                <button type="button" disabled={busy} className="secondary"
                  onClick={() => runAction(() => onUpdate(surgery.id, { confirm: true }), "Cirugía confirmada.")}>
                  <ShieldCheck size={15}/>Confirmar
                </button>
              )}
              {canActOnThis && surgery.status === "planned" && (
                <button type="button" disabled={busy} className="primary disabled:opacity-50"
                  onClick={() => runAction(() => onUpdate(surgery.id, { status: "in_progress" }), "Cirugía iniciada.")}>
                  <Play size={15}/>Iniciar cirugía
                </button>
              )}
              {canActOnThis && surgery.status === "in_progress" && (
                <button type="button" disabled={busy} className="primary disabled:opacity-50"
                  onClick={() => {
                    if (window.confirm("¿Finalizar esta cirugía y cerrar la atención quirúrgica?")) {
                      runAction(() => onUpdate(surgery.id, { status: "completed" }), "Cirugía finalizada.")
                    }
                  }}>
                  <CheckCircle2 size={15}/>Finalizar cirugía
                </button>
              )}
            </div>
          </div>
        </footer>
      </div>
    </dialog>
  )
}

function DepositCashSelector() {
  const [sessions, setSessions] = useState(null)
  const [error, setError] = useState("")
  useEffect(() => {
    api("cash-sessions").then(rows => setSessions(rows.filter(s => s.status === "open" && !s.is_previous_day)))
      .catch(err => setError(err.message))
  }, [])
  if (!sessions) return <p className="sm:col-span-3">{error || "Consultando cajas…"}</p>
  if (!sessions.length) return <p className="sm:col-span-3">Sin caja abierta para hoy.</p>
  return <label className="sm:col-span-3">Caja de la seña
    <select className="field" required name="cash_session_id" defaultValue={sessions.length === 1 ? sessions[0].id : ""}>
      <option disabled value="">Elegí una caja</option>
      {sessions.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  </label>
}
