import SearchPicker from "../SearchPicker"
import React, { useEffect, useId, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { authenticatedRequest as api } from "../../useSession"
import {
  AlertTriangle, Check, FileCheck2, FileText, Plus, Printer,
  Receipt, RotateCcw, Stethoscope, Trash2, Wallet, X,
} from "lucide-react"
import {
  ars, formatDateTime, orderKindLabels, orderStatusStyles,
  paymentMethods, paymentStatusStyles,
} from "../../data/billing"

function ConsultationSummary({ encounterId }) {
  const [visit, setVisit] = useState(null)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    api("encounters/" + encounterId)
      .then(data => { if (active) setVisit(data) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [encounterId, retry])

  if (error) return <p role="alert" className="text-sm text-red-700">
    No se pudo cargar la nota. {error}{" "}
    <button type="button" className="underline" onClick={() => { setError(""); setRetry(n => n + 1) }}>Reintentar</button>
  </p>
  if (!visit) return <p role="status" className="text-sm text-slate-600">Cargando nota de consulta…</p>
  const note = visit.latest_note
  if (!note) return <p className="text-sm text-slate-600">La consulta todavía no tiene una nota guardada.</p>
  const details = [
    ["Antecedentes", note.history], ["Examen general", note.general_exam],
    ["Examen específico", note.specific_exam], ["Diagnóstico presuntivo", note.presumptive_diagnosis],
    ["Peso", note.weight_kg && note.weight_kg + " kg"],
    ["Temperatura", note.temperature_c && note.temperature_c + " °C"],
  ].filter(([, text]) => text)
  return <section className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/60 p-4 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <Stethoscope size={17} className="text-teal-800"/>
      <h2 className="font-semibold">Nota de consulta</h2>
      <span className="text-xs text-slate-600">{note.author_name} · {formatDateTime(note.signed_at || note.updated_at)}</span>
      <span className={"rounded-full px-2 py-0.5 text-xs font-medium " + (note.signed_at ? "bg-teal-100 text-teal-900" : "bg-amber-100 text-amber-900")}>
        {note.signed_at ? "Firmada" : "Borrador"}
      </span>
    </div>
    <p className="whitespace-pre-wrap break-words"><strong>Motivo</strong> · {note.reason}</p>
    {note.treatment && <p className="whitespace-pre-wrap break-words"><strong>Tratamiento e indicaciones</strong> · {note.treatment}</p>}
    {!!details.length && <details>
      <summary className="cursor-pointer font-medium text-teal-800">Más datos de la consulta</summary>
      {details.map(([title, text]) => <p key={title} className="mt-2 whitespace-pre-wrap break-words"><strong>{title}</strong> · {text}</p>)}
    </details>}
  </section>
}

const esc = value =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

function printInternalDocument(order, doc) {
  const win = window.open("", "_blank", "width=760,height=900")
  if (!win) return
  const rows = order.lines.map(l => `
    <tr>
      <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace">${esc(l.item_code)}</td>
      <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${esc(l.description)}</td>
      <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${Number(l.quantity)}</td>
      <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${esc(ars(l.unit_price))}</td>
      <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600">${esc(ars(l.subtotal))}</td>
    </tr>
  `).join("")
  win.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Comprobante ${esc(doc.series)}-${esc(doc.number)}</title></head>
  <body style="font-family:Inter,system-ui,sans-serif;color:#0f172a;padding:32px;max-width:700px;margin:auto">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f766e;padding-bottom:16px">
      <div>
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#0f766e;font-weight:700">Comprobante interno X</div>
        <h1 style="margin:4px 0 0;font-size:22px">${esc(doc.series)} · Nº ${esc(doc.number)}</h1>
        <p style="margin:6px 0 0;font-size:12px;font-weight:700;color:#92400e">DOCUMENTO NO VÁLIDO COMO FACTURA</p>
      </div>
      <div style="text-align:right;font-size:13px;color:#475569">
        <div>Fecha: ${esc(formatDateTime(doc.issued_at))}</div>
        <div>Cliente: <strong>${esc(doc.recipient)}</strong></div>
        ${order.pet_name ? `<div>Paciente: ${esc(order.pet_name)} (${esc(order.record_number)})</div>` : ""}
      </div>
    </div>
    <table style="width:100%;border-collapse:collapse;margin-top:20px;font-size:13px">
      <thead>
        <tr style="background:#f8fafc;text-align:left">
          <th style="padding:8px;border-bottom:1px solid #cbd5e1">Código</th>
          <th style="padding:8px;border-bottom:1px solid #cbd5e1">Detalle</th>
          <th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right">Cant.</th>
          <th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right">P. unit.</th>
          <th style="padding:8px;border-bottom:1px solid #cbd5e1;text-align:right">Subtotal</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="margin-top:20px;display:flex;justify-content:flex-end;font-size:18px;font-weight:700">
      Total: ${esc(ars(doc.total))}
    </div>
    <p style="margin-top:28px;font-size:11px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:12px">
      Detalle interno de prestaciones y consumos · Documento X no válido como comprobante fiscal ante ARCA.
    </p>
  </body></html>`)
  win.document.close()
  win.focus()
  win.print()
}

export default function OrderModal({
  order,
  account,
  items = [],
  clientCredits = [],
  onAddLine,
  onDeleteLine,
  onImportEstimate,
  onCloseOrder,
  onVoidOrder,
  onCreatePayment,
  onAllocatePayment,
  onReverseAllocation,
  onIssueInternalDoc,
  onVoidInternalDoc,
  onRegisterInvoice,
  onVoidInvoice,
  close,
}) {
  const ref = useRef(null)
  const idPrefix = useId()
  useEffect(() => { ref.current.showModal() }, [])

  const isAdmin = account?.role === "admin"
  const isCashier = isAdmin || account?.role === "receptionist"
  const isOpen = order.status === "open"
  const isClosed = order.status === "closed"
  const documentLabel = isClosed ? "venta" : "comanda"
  const isVoid = order.status === "void"
  const balance = Number(order.balance || 0)
  const total = Number(order.total || 0)

  const [tab, setTab] = useState(isOpen ? "lines" : balance > 0 ? "payments" : "documents")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  // Line add state
  const [itemId, setItemId] = useState("")
  const [lineDesc, setLineDesc] = useState("")
  const [lineQty, setLineQty] = useState("1")
  const [linePrice, setLinePrice] = useState("")

  // Close sin cargo reason
  const [zeroReason, setZeroReason] = useState("")

  // Payment form
  const [payAmount, setPayAmount] = useState("")
  const [payMethod, setPayMethod] = useState("Efectivo")
  const [payRef, setPayRef] = useState("")

  useEffect(() => {
    setPayAmount(balance > 0 ? String(balance) : "")
  }, [balance, order.id])

  const [kindLabel, kindBadge] = orderKindLabels[order.kind] || [order.kind, "bg-slate-100 text-slate-700"]
  const [statusLabel, statusBadge] = orderStatusStyles[order.status] || [order.status, "bg-slate-100"]
  const [payLabel, payBadge] = paymentStatusStyles[order.payment_status] || [order.payment_status, "bg-slate-100"]

  // Client unallocated normal payments (non-deposit, since surgery deposits appear in order.available_deposits)
  const usableCredits = clientCredits.filter(
    p => p.owner_id === order.owner_id && p.kind === "payment" && Number(p.available_amount) > 0
  )

  function selectCatalogItem(nextId) {
    setItemId(nextId)
    const found = items.find(i => i.id === nextId)
    if (!found) {
      setLineDesc("")
      setLinePrice("")
    } else {
      setLineDesc(found.name)
      setLinePrice(String(found.current_price))
    }
  }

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

  async function handleAddLine(e) {
    e.preventDefault()
    if (!itemId) return
    await runAction(async () => {
      await onAddLine(order.id, {
        item_id: itemId,
        description: lineDesc.trim(),
        quantity: lineQty,
        unit_price: linePrice,
      })
      setLineQty("1")
    }, "Consumo agregado a la comanda.")
  }

  async function handleCollect(e) {
    e.preventDefault()
    await runAction(async () => {
      await onCreatePayment({
        owner_id: order.owner_id,
        order_id: order.id,
        amount: payAmount,
        method: payMethod,
        reference: payRef.trim(),
      })
      setPayRef("")
    }, "Cobro registrado y aplicado a la " + documentLabel + ".")
  }

  async function handleRegisterInvoice(e) {
    e.preventDefault()
    const form = e.currentTarget
    const values = Object.fromEntries(new FormData(form))
    await runAction(async () => {
      await onRegisterInvoice(order.id, {
        issuer_tax_id: values.issuer_tax_id.trim(),
        kind: values.kind,
        point_of_sale: values.point_of_sale.trim(),
        number: values.number.trim(),
        issued_on: values.issued_on || null,
        recipient: values.recipient.trim(),
        external_ref: (values.external_ref || "").trim(),
      })
      form.reset()
    }, "Factura fiscal registrada.")
  }

  const tabs = [
    ["lines", `Consumos (${order.lines.length})`, Receipt],
    ["payments", `Cobros y señas`, Wallet],
    ["documents", "Comprobantes", FileText],
  ]

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto max-h-none w-[min(96vw,820px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <div className="flex max-h-[92dvh] flex-col text-sm">
        <header className="flex shrink-0 items-start gap-3 border-b px-4 py-4 sm:px-6">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <Receipt size={21}/>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={"rounded-full px-2.5 py-0.5 text-xs font-semibold " + (isClosed ? "bg-teal-100 text-teal-900" : isOpen ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700")}>
                {statusLabel}
              </span>
              <span className={"text-xs font-medium " + kindBadge}>{kindLabel}</span>
              {!isVoid && (!isOpen || order.payment_status !== "unpaid") && (
                <span className={"rounded-full px-2.5 py-0.5 text-xs font-medium " + payBadge}>{payLabel}</span>
              )}
            </div>
            <h1 id={idPrefix + "-title"} className="mt-1 truncate text-lg font-semibold tracking-tight sm:text-xl">
              <Link to={"/clientes/" + order.owner_id} onClick={() => ref.current.close()}
                className="text-teal-900 hover:underline">
                {order.owner_name}
              </Link>
              {order.pet_name && (
                <span className="font-normal text-slate-600">
                  {" · "}
                  <Link to={"/pacientes/" + order.pet_id} onClick={() => ref.current.close()}
                    className="font-medium text-teal-700 hover:underline">
                    {order.pet_name}
                  </Link>
                  {order.record_number ? ` (${order.record_number})` : ""}
                </span>
              )}
            </h1>
            <p className="text-xs text-slate-600">
              {isClosed && order.closed_at
                ? `Venta confirmada ${formatDateTime(order.closed_at)} (${order.closed_by_name})`
                : `Abierta ${formatDateTime(order.created_at)}`}
              {order.surgery_type_name && ` · ${order.surgery_type_name}`}
              {order.veterinarian_name && ` · ${order.veterinarian_name}`}
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={19}/></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
          {/* Resumen económico */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total de la {documentLabel}</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{ars(order.total)}</p>
              {order.accepted_estimate_total !== null && (
                <p className="text-[11px] text-slate-600">
                  Presup.: {ars(order.accepted_estimate_total)}
                  {Number(order.estimate_diff) !== 0 && (
                    <span className={Number(order.estimate_diff) > 0 ? " ml-1 font-semibold text-amber-800" : " ml-1 font-semibold text-slate-700"}>
                      ({Number(order.estimate_diff) > 0 ? "+" : ""}{ars(order.estimate_diff)})
                    </span>
                  )}
                </p>
              )}
            </div>
            <div className="rounded-xl border bg-slate-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Cobrado / aplicado</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{ars(order.allocated_total)}</p>
              <p className="text-[11px] text-slate-600">Imputaciones vigentes</p>
            </div>
            <div className="col-span-2 rounded-xl border bg-slate-50 p-3.5 sm:col-span-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">Saldo pendiente</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-teal-800">{ars(order.balance)}</p>
              <p className="text-[11px] text-slate-600">
                {balance > 0 ? "Pendiente de cobro" : "Sin saldo pendiente"}
              </p>
            </div>
          </div>

          {order.kind === "consultation" && order.encounter_id &&
            <ConsultationSummary key={order.encounter_id} encounterId={order.encounter_id}/>}

          {/* Pestañas */}
          <div role="tablist" aria-label={"Secciones de la " + documentLabel} className="flex gap-3 overflow-x-auto whitespace-nowrap border-b">
            {tabs.map(([key, label, Icon]) => (
              <button key={key} id={`${idPrefix}-tab-${key}`} type="button" role="tab"
                aria-selected={tab === key}
                onClick={() => { setTab(key); setError(""); setNotice("") }}
                className="relative flex items-center gap-1.5 border-b-2 border-transparent px-2 pb-2.5 text-xs font-semibold text-slate-600 aria-selected:border-teal-700 aria-selected:text-teal-800 sm:text-sm">
                <Icon size={15}/>{label}
              </button>
            ))}
          </div>

          {/* TAB 1: CONSUMOS */}
          {tab === "lines" && (
            <div role="tabpanel" aria-labelledby={`${idPrefix}-tab-lines`} className="space-y-4">
              {isOpen && order.accepted_estimate_id && !order.lines.length && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-xs text-teal-950">
                  <div>
                    <p className="font-semibold">Esta cirugía tiene un presupuesto aceptado ({ars(order.accepted_estimate_total)}).</p>
                    <p className="text-teal-800">Podés importar sus líneas a la comanda y luego ajustar cantidades o insumos reales.</p>
                  </div>
                  <button type="button" disabled={busy} className="primary py-1.5 text-xs"
                    onClick={() => runAction(() => onImportEstimate(order.id), "Líneas importadas del presupuesto aceptado.")}>
                    Importar presupuesto
                  </button>
                </div>
              )}

              <div tabIndex={0} role="region" aria-label={"Renglones de la " + documentLabel}
                className="overflow-x-auto rounded-xl border">
                <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                    <tr className="border-b">
                      <th scope="col" className="px-3 py-2.5">Código</th>
                      <th scope="col" className="px-3 py-2.5">Descripción</th>
                      <th scope="col" className="px-3 py-2.5 text-right">Cant.</th>
                      <th scope="col" className="px-3 py-2.5 text-right">P. unit.</th>
                      <th scope="col" className="px-3 py-2.5 text-right">Subtotal</th>
                      {isOpen && <th scope="col" className="px-3 py-2.5 text-right">Quitar</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {order.lines.map(l => (
                      <tr key={l.id}>
                        <th scope="row" className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-slate-700">{l.item_code}</th>
                        <td className="px-3 py-2.5">
                          <p className="font-medium text-slate-900">{l.description}</p>
                          <p className="text-[11px] text-slate-500">Cargó {l.added_by_name}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{Number(l.quantity)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{ars(l.unit_price)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">{ars(l.subtotal)}</td>
                        {isOpen && (
                          <td className="px-3 py-2.5 text-right">
                            <button type="button" disabled={busy} aria-label={"Quitar " + l.description}
                              className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700"
                              onClick={() => runAction(() => onDeleteLine(order.id, l.id), "Renglón quitado.")}>
                              <Trash2 size={14}/>
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                    {!order.lines.length && (
                      <tr>
                        <td colSpan={isOpen ? 6 : 5} className="px-4 py-6 text-center text-slate-500">
                          Todavía no hay consumos cargados en esta {documentLabel}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {isOpen && (
                <form onSubmit={handleAddLine} className="grid gap-3 rounded-xl border bg-slate-50 p-4">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700">Agregar consumo o producto</h2>
                  <div className="grid gap-2.5 sm:grid-cols-[1fr_100px_140px]">
                    <div className="sm:col-span-full">
                      <label htmlFor={idPrefix + "-add-item"}>Catálogo</label>
                      <SearchPicker id={idPrefix + "-add-item"} label="Artículo" placeholder="Buscar producto o servicio"
                        options={items.map(it => ({ id: it.id, title: it.name, detail: ars(it.current_price) }))}
                        value={itemId} onChange={selectCatalogItem}/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-add-desc"} className="block text-[11px] font-medium text-slate-600">Descripción</label>
                      <input id={idPrefix + "-add-desc"} required className="field py-1.5 text-xs"
                        value={lineDesc} onChange={e => setLineDesc(e.target.value)}/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-add-qty"} className="block text-[11px] font-medium text-slate-600">Cant.</label>
                      <input id={idPrefix + "-add-qty"} required type="number" step="0.001" min="0.001"
                        className="field py-1.5 text-xs tabular-nums" value={lineQty}
                        onChange={e => setLineQty(e.target.value)}/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-add-price"} className="block text-[11px] font-medium text-slate-600">P. unit.</label>
                      <input id={idPrefix + "-add-price"} required type="number" step="0.01" min="0"
                        className="field py-1.5 text-xs tabular-nums" value={linePrice}
                        onChange={e => setLinePrice(e.target.value)}/>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button type="submit" disabled={busy || !itemId} className="primary py-1.5 text-xs disabled:opacity-50">
                      <Plus size={14}/>Agregar a comanda
                    </button>
                  </div>
                </form>
              )}

              {isOpen && isCashier && (
                <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border p-4">
                  <div className="min-w-56 flex-1">
                    <p className="font-semibold text-slate-900">Cerrar comanda y pasar a venta</p>
                    <p className="text-xs text-slate-600">
                      Al cerrar deja de ser comanda, se convierte en una venta con importes congelados y habilita la emisión de comprobantes.
                    </p>
                    {total === 0 && (
                      <div className="mt-2">
                        <label htmlFor={idPrefix + "-zero"} className="block text-xs font-medium text-amber-900">
                          Motivo de cierre sin cargo (obligatorio)
                        </label>
                        <input id={idPrefix + "-zero"} className="field mt-1 text-xs"
                          value={zeroReason} onChange={e => setZeroReason(e.target.value)}
                          placeholder="Ej. Control postoperatorio incluido en cirugía"/>
                      </div>
                    )}
                  </div>
                  <button type="button" disabled={busy} className="primary disabled:opacity-50"
                    onClick={() => runAction(() => onCloseOrder(order.id, zeroReason.trim()), "Comanda cerrada: pasó a ser una venta.")}>
                    <Check size={15}/>Cerrar y pasar a venta
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: COBROS Y SEÑAS */}
          {tab === "payments" && (
            <div role="tabpanel" aria-labelledby={`${idPrefix}-tab-payments`} className="space-y-4">
              {/* Señas quirúrgicas disponibles */}
              {isCashier && !isVoid && balance > 0 && !!order.available_deposits.length && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                  <p className="font-semibold text-slate-950">Señas quirúrgicas disponibles para aplicar</p>
                  {order.available_deposits.map(dep => (
                    <div key={dep.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <div>
                        <span className="font-semibold text-slate-900">{dep.method}</span>
                        {dep.reference && <span className="ml-1.5 text-slate-500">Ref: {dep.reference}</span>}
                        <p className="text-[11px] text-slate-500">
                          Recibida {formatDateTime(dep.paid_at)} · Disponible: <strong>{ars(dep.available_amount)}</strong>
                        </p>
                      </div>
                      <button type="button" disabled={busy} className="primary py-1 text-xs"
                        onClick={() => runAction(
                          () => onAllocatePayment(dep.id, order.id),
                          "Seña aplicada a la " + documentLabel + "."
                        )}>
                        Aplicar {ars(Math.min(Number(dep.available_amount), balance))}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Créditos a favor del cliente (pagos no aplicados aún) */}
              {isCashier && !isVoid && balance > 0 && !!usableCredits.length && (
                <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/60 p-4 text-xs">
                  <p className="font-semibold text-teal-950">Saldo a favor disponible del cliente</p>
                  {usableCredits.map(pay => (
                    <div key={pay.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2">
                      <div>
                        <span className="font-semibold">{pay.method}</span>
                        {pay.reference && <span className="ml-1.5 text-slate-500">Ref: {pay.reference}</span>}
                        <p className="text-[11px] text-slate-500">Disponible: <strong>{ars(pay.available_amount)}</strong></p>
                      </div>
                      <button type="button" disabled={busy} className="secondary py-1 text-xs"
                        onClick={() => runAction(
                          () => onAllocatePayment(pay.id, order.id),
                          "Saldo a favor aplicado a la " + documentLabel + "."
                        )}>
                        Aplicar {ars(Math.min(Number(pay.available_amount), balance))}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Cobrar saldo ahora */}
              {isCashier && !isVoid && balance > 0 && (
                <form onSubmit={handleCollect} className="grid gap-3 rounded-xl border bg-slate-50 p-4 sm:grid-cols-3 sm:items-end">
                  <div className="sm:col-span-3">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-700">Registrar cobro sobre esta {documentLabel}</h2>
                  </div>
                  <div>
                    <label htmlFor={idPrefix + "-pay-amt"} className="block text-xs font-medium">Monto (ARS)</label>
                    <input id={idPrefix + "-pay-amt"} type="number" step="0.01" min="0.01" required
                      className="field tabular-nums" value={payAmount}
                      onChange={e => setPayAmount(e.target.value)}/>
                  </div>
                  <div>
                    <label htmlFor={idPrefix + "-pay-method"} className="block text-xs font-medium">Medio de pago</label>
                    <select id={idPrefix + "-pay-method"} className="field" value={payMethod}
                      onChange={e => setPayMethod(e.target.value)}>
                      {paymentMethods.map(m => <option key={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={idPrefix + "-pay-ref"} className="block text-xs font-medium">Referencia / lote</label>
                    <input id={idPrefix + "-pay-ref"} className="field" value={payRef}
                      onChange={e => setPayRef(e.target.value)} placeholder="Opcional"/>
                  </div>
                  <div className="flex justify-end sm:col-span-3">
                    <button type="submit" disabled={busy} className="primary disabled:opacity-50">
                      <Wallet size={15}/>Registrar cobro
                    </button>
                  </div>
                </form>
              )}

              {/* Historial de imputaciones */}
              <div className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Imputaciones registradas</h2>
                {!order.allocations.length ? (
                  <p className="rounded-lg border bg-slate-50 p-4 text-xs text-slate-600">
                    Todavía no se aplicaron cobros ni señas a esta {documentLabel}.
                  </p>
                ) : (
                  <div className="divide-y rounded-xl border text-xs">
                    {order.allocations.map(a => {
                      const reversed = Boolean(a.reversed_at)
                      return (
                        <div key={a.id} className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 ${reversed ? "bg-slate-50 text-slate-500" : ""}`}>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                a.payment_kind === "deposit" ? "bg-slate-100 text-slate-900" : "bg-teal-50 text-teal-800"
                              }`}>
                                {a.payment_kind === "deposit" ? "Seña" : "Cobro"}
                              </span>
                              <span className={reversed ? "line-through" : "font-semibold text-slate-900"}>
                                {a.payment_method}
                              </span>
                              {a.payment_reference && <span className="text-slate-500">Ref: {a.payment_reference}</span>}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500">Aplicado {formatDateTime(a.applied_at)}</p>
                            {reversed && (
                              <p className="mt-1 text-[11px] text-red-700">
                                Revertido ({formatDateTime(a.reversed_at)}): {a.reversal_reason}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            <strong className={`text-sm tabular-nums ${reversed ? "line-through" : "text-slate-900"}`}>
                              {ars(a.amount)}
                            </strong>
                            {isCashier && !reversed && (
                              <button type="button" disabled={busy} className="secondary py-1 text-xs text-red-700"
                                onClick={() => {
                                  const reason = window.prompt("Motivo de la reversión de imputación:")
                                  if (reason && reason.trim()) {
                                    runAction(() => onReverseAllocation(a.payment_id, a.id, reason.trim()), "Imputación revertida.")
                                  }
                                }}>
                                <RotateCcw size={13}/>Revertir
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: COMPROBANTES */}
          {tab === "documents" && (
            <div role="tabpanel" aria-labelledby={`${idPrefix}-tab-documents`} className="space-y-4">
              {!isClosed && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Cerrá la comanda para pasarla a venta y habilitar el Comprobante interno X o el registro de factura fiscal.
                </p>
              )}

              {/* Comprobante interno X */}
              <section className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-slate-900">Comprobante interno X</h2>
                    <p className="text-xs text-slate-600">Detalle para el cliente · Leyenda ARCA: DOCUMENTO NO VÁLIDO COMO FACTURA.</p>
                  </div>
                  {order.active_internal_document && (
                    <div className="flex gap-2">
                      <button type="button" className="secondary py-1.5 text-xs"
                        onClick={() => printInternalDocument(order, order.active_internal_document)}>
                        <Printer size={14}/>Imprimir X
                      </button>
                      {isAdmin && (
                        <button type="button" disabled={busy} className="secondary py-1.5 text-xs text-red-700"
                          onClick={() => {
                            const reason = window.prompt("Motivo de anulación del comprobante interno X:")
                            if (reason && reason.trim()) {
                              runAction(
                                () => onVoidInternalDoc(order.id, order.active_internal_document.id, reason.trim()),
                                "Comprobante interno anulado."
                              )
                            }
                          }}>
                          Anular X
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {order.active_internal_document ? (
                  <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-teal-900">
                        {order.active_internal_document.series} · Nº {order.active_internal_document.number}
                      </span>
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        NO VÁLIDO COMO FACTURA
                      </span>
                    </div>
                    <p className="mt-1.5 text-slate-700">
                      Destinatario: <strong>{order.active_internal_document.recipient}</strong> · Total: <strong>{ars(order.active_internal_document.total)}</strong>
                    </p>
                    <p className="text-[11px] text-slate-500">Emitido {formatDateTime(order.active_internal_document.issued_at)}</p>
                  </div>
                ) : isClosed && isCashier ? (
                  <button type="button" disabled={busy} className="primary py-1.5 text-xs"
                    onClick={() => runAction(() => onIssueInternalDoc(order.id, order.owner_name), "Comprobante interno X emitido.")}>
                    <FileCheck2 size={14}/>Emitir Comprobante interno X
                  </button>
                ) : null}
              </section>

              {/* Factura fiscal externa */}
              <section className="space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-slate-900">Factura fiscal externa (ARCA)</h2>
                    <p className="text-xs text-slate-600">Registrá los datos de la factura emitida en el facturador fiscal externo.</p>
                  </div>
                  {order.active_sales_invoice && isAdmin && (
                    <button type="button" disabled={busy} className="secondary py-1.5 text-xs text-red-700"
                      onClick={() => {
                        const reason = window.prompt("Motivo de anulación del registro de factura fiscal:")
                        if (reason && reason.trim()) {
                          runAction(
                            () => onVoidInvoice(order.id, order.active_sales_invoice.id, reason.trim()),
                            "Registro de factura anulado."
                          )
                        }
                      }}>
                      Anular registro
                    </button>
                  )}
                </div>

                {order.active_sales_invoice ? (
                  <div className="rounded-lg border bg-slate-50 p-3.5 text-xs">
                    <p className="font-semibold text-slate-900">
                      {order.active_sales_invoice.kind} {order.active_sales_invoice.point_of_sale}-{order.active_sales_invoice.number}
                    </p>
                    <p className="mt-1 text-slate-700">
                      CUIT emisor: {order.active_sales_invoice.issuer_tax_id} · Fecha: {order.active_sales_invoice.issued_on} · Total: <strong>{ars(order.active_sales_invoice.total)}</strong>
                    </p>
                    {order.active_sales_invoice.external_ref && (
                      <p className="text-slate-600">CAE / Ref.: {order.active_sales_invoice.external_ref}</p>
                    )}
                  </div>
                ) : isClosed && isCashier ? (
                  <form onSubmit={handleRegisterInvoice} className="grid gap-3 rounded-lg border bg-slate-50 p-3.5 text-xs sm:grid-cols-3">
                    <div>
                      <label htmlFor={idPrefix + "-inv-cuit"} className="block font-medium">CUIT emisor</label>
                      <input id={idPrefix + "-inv-cuit"} name="issuer_tax_id" required className="field py-1.5 text-xs"
                        placeholder="30-71122334-9"/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-inv-kind"} className="block font-medium">Tipo</label>
                      <select id={idPrefix + "-inv-kind"} name="kind" className="field py-1.5 text-xs" defaultValue="FC-B">
                        <option>FC-B</option>
                        <option>FC-C</option>
                        <option>FC-A</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-inv-pos"} className="block font-medium">Punto de venta</label>
                      <input id={idPrefix + "-inv-pos"} name="point_of_sale" required className="field py-1.5 text-xs"
                        defaultValue="0001"/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-inv-num"} className="block font-medium">Número</label>
                      <input id={idPrefix + "-inv-num"} name="number" required className="field py-1.5 text-xs"
                        placeholder="00000123"/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-inv-rec"} className="block font-medium">Receptor</label>
                      <input id={idPrefix + "-inv-rec"} name="recipient" className="field py-1.5 text-xs"
                        defaultValue={order.owner_name}/>
                    </div>
                    <div>
                      <label htmlFor={idPrefix + "-inv-ref"} className="block font-medium">CAE / Referencia</label>
                      <input id={idPrefix + "-inv-ref"} name="external_ref" className="field py-1.5 text-xs"
                        placeholder="Opcional"/>
                    </div>
                    <div className="flex justify-end sm:col-span-3">
                      <button type="submit" disabled={busy} className="secondary py-1.5 text-xs">
                        Registrar factura fiscal
                      </button>
                    </div>
                  </form>
                ) : null}
              </section>
            </div>
          )}
        </div>

        <footer className="shrink-0 space-y-2 border-t bg-white px-4 py-3 sm:px-6">
          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          {notice && <p role="status" className="text-xs font-medium text-teal-800">{notice}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && !isVoid && (
              <button type="button" disabled={busy} className="secondary text-xs text-red-700"
                onClick={() => {
                  const reason = window.prompt("Motivo de anulación de la " + documentLabel + ":")
                  if (reason && reason.trim()) {
                    runAction(() => onVoidOrder(order.id, reason.trim()), isClosed ? "Venta anulada." : "Comanda anulada.")
                  }
                }}>
                <AlertTriangle size={14}/>Anular {documentLabel}
              </button>
            )}
            <button type="button" className="secondary ml-auto" onClick={() => ref.current.close()}>Cerrar</button>
          </div>
        </footer>
      </div>
    </dialog>
  )
}
