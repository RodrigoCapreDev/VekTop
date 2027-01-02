import SearchPicker from "../SearchPicker"
import ReasonConfirmDialog from "../ReasonConfirmDialog"
import React, { useEffect, useId, useMemo, useRef, useState } from "react"
import { Link } from "react-router-dom"
import {
  AlertTriangle, Check, ChevronDown, FileCheck2, FileText, Percent, Plus,
  Printer, Receipt, RotateCcw, Tag, Trash2, Wallet, X,
} from "lucide-react"
import {
  ars, computeDiscountPreview, formatDateTime, formatDiscountRule,
  itemBadge, itemKindLabels, orderKindLabels, orderStatusStyles, paymentStatusStyles,
  roundMoney,
} from "../../data/billing"
import PaymentSplitsEditor, {
  makePaymentRow, summarizePaymentRows,
} from "./PaymentSplitsEditor"

const esc = value =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")

function printInternalDocument(order, doc) {
  const win = window.open("", "_blank", "width=760,height=900")
  if (!win) return
  const rows = order.lines.map(l => {
    const isDisc = l.is_discount || Number(l.unit_price) < 0
    return `
      <tr style="${isDisc ? "background:#ecfdf5;color:#065f46" : ""}">
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-family:monospace">${esc(l.item_code)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0">${esc(l.description)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${Number(l.quantity)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${esc(ars(l.unit_price))}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:600">${esc(ars(l.subtotal))}</td>
      </tr>
    `
  }).join("")

  const discountTotal = Number(order.discount_total || 0)
  const activeAllocs = (order.allocations || []).filter(a => !a.reversed_at)
  const paymentsHtml = activeAllocs.length
    ? `<div style="margin-top:16px;padding:12px;border:1px solid #e2e8f0;border-radius:8px;font-size:12px;color:#334155">
        <div style="font-weight:700;margin-bottom:6px;text-transform:uppercase;font-size:11px;color:#64748b">Medios de pago aplicados</div>
        ${activeAllocs.map(a => `
          <div style="display:flex;justify-content:space-between;padding:2px 0">
            <span>${esc(a.payment_kind === "deposit" ? "Seña · " : "")}${esc(a.payment_method)}${a.payment_reference ? ` (${esc(a.payment_reference)})` : ""}</span>
            <strong>${esc(ars(a.amount))}</strong>
          </div>
        `).join("")}
      </div>`
    : ""

  win.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Comprobante ${esc(doc.series)}-${esc(doc.number)}</title></head>
  <body style="font-family:Inter,system-ui,sans-serif;color:#0f172a;padding:32px;max-width:720px;margin:auto">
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
    <div style="margin-top:18px;margin-left:auto;max-width:280px;font-size:13px">
      ${discountTotal > 0 ? `
        <div style="display:flex;justify-content:space-between;padding:3px 0;color:#475569">
          <span>Subtotal</span><span>${esc(ars(order.subtotal_before_discounts))}</span>
        </div>
        <div style="display:flex;justify-content:space-between;padding:3px 0;color:#065f46;font-weight:600">
          <span>Descuentos</span><span>−${esc(ars(discountTotal))}</span>
        </div>
      ` : ""}
      <div style="display:flex;justify-content:space-between;padding:8px 0 0;margin-top:6px;border-top:2px solid #0f172a;font-size:18px;font-weight:700">
        <span>Total</span><span>${esc(ars(doc.total))}</span>
      </div>
    </div>
    ${paymentsHtml}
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
  onCheckoutOrder,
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
  const isVoid = order.status === "void"
  const documentLabel = isClosed ? "venta" : "comanda"

  const subtotalBeforeDiscounts = Number(order.subtotal_before_discounts ?? order.total ?? 0)
  const discountTotal = Number(order.discount_total || 0)
  const total = Number(order.total || 0)
  const balance = Number(order.balance || 0)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  // Regular items vs discount items from catalog
  const regularItems = useMemo(() => items.filter(i => i.kind !== "discount"), [items])
  const discountItems = useMemo(() => items.filter(i => i.kind === "discount"), [items])

  // Add regular line form
  const [itemId, setItemId] = useState("")
  const [lineDesc, setLineDesc] = useState("")
  const [lineQty, setLineQty] = useState("1")
  const [linePrice, setLinePrice] = useState("")

  // Add discount form
  const [showDiscountForm, setShowDiscountForm] = useState(false)
  const [discountItemId, setDiscountItemId] = useState("")
  const [discountDesc, setDiscountDesc] = useState("")
  const [discountAmount, setDiscountAmount] = useState("")

  const selectedDiscountItem = useMemo(
    () => discountItems.find(d => d.id === discountItemId) || null,
    [discountItems, discountItemId]
  )
  const discountPreview = useMemo(
    () => computeDiscountPreview(selectedDiscountItem, order.lines),
    [selectedDiscountItem, order.lines]
  )

  useEffect(() => {
    if (!selectedDiscountItem) return
    setDiscountDesc(selectedDiscountItem.name)
    setDiscountAmount(discountPreview.amount > 0 ? String(discountPreview.amount) : "")
  }, [selectedDiscountItem?.id, discountPreview.amount])

  // Checkout / multi-payment state
  const [paymentRows, setPaymentRows] = useState(() =>
    balance > 0 ? [makePaymentRow("Efectivo", String(balance), "")] : [makePaymentRow("Efectivo", "", "")]
  )
  const [autoIssueDoc, setAutoIssueDoc] = useState(true)
  const [zeroReason, setZeroReason] = useState("")
  const [reasonModal, setReasonModal] = useState(null)

  useEffect(() => {
    setPaymentRows(
      balance > 0 ? [makePaymentRow("Efectivo", String(balance), "")] : [makePaymentRow("Efectivo", "", "")]
    )
  }, [balance, order.id])

  const { validRows: plannedPayments, plannedTotal, overpaid } = useMemo(
    () => summarizePaymentRows(paymentRows, balance),
    [paymentRows, balance]
  )

  const [kindLabel, kindBadge] = orderKindLabels[order.kind] || [order.kind, "bg-slate-100 text-slate-700"]
  const [statusLabel] = orderStatusStyles[order.status] || [order.status, "bg-slate-100"]
  const [payLabel, payBadge] = paymentStatusStyles[order.payment_status] || [order.payment_status, "bg-slate-100"]

  const usableCredits = order.owner_id
    ? clientCredits.filter(
        p => p.owner_id === order.owner_id && p.kind === "payment" && Number(p.available_amount) > 0
      )
    : []

  function selectCatalogItem(nextId) {
    setItemId(nextId)
    const found = regularItems.find(i => i.id === nextId)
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
      setItemId("")
      setLineDesc("")
      setLineQty("1")
      setLinePrice("")
    }, "Ítem agregado.")
  }

  async function handleAddDiscount(e) {
    e.preventDefault()
    if (!discountItemId) return
    const parsed = roundMoney(Number(discountAmount || 0))
    if (parsed <= 0) {
      setError("El importe del descuento debe ser mayor a cero.")
      return
    }
    await runAction(async () => {
      await onAddLine(order.id, {
        item_id: discountItemId,
        description: discountDesc.trim() || selectedDiscountItem?.name || "Descuento",
        quantity: "1",
        unit_price: String(parsed),
      })
      setDiscountItemId("")
      setDiscountDesc("")
      setDiscountAmount("")
      setShowDiscountForm(false)
    }, "Descuento aplicado.")
  }

  async function handleCheckout({ closeNow, withPayments }) {
    if (withPayments && overpaid) {
      setError("La suma de los medios de pago supera el saldo pendiente.")
      return
    }
    if (closeNow && total === 0 && !zeroReason.trim()) {
      setError("Indicá el motivo para cerrar la comanda sin cargo.")
      return
    }
    const paymentsPayload = withPayments ? plannedPayments : []
    const payload = {
      close: closeNow,
      reason: zeroReason.trim(),
      payments: paymentsPayload,
      issue_internal_document: Boolean(closeNow && autoIssueDoc && total > 0),
      recipient: order.owner_name,
    }
    await runAction(async () => {
      if (onCheckoutOrder) {
        await onCheckoutOrder(order.id, payload)
      } else {
        // Fallback si se usara en un contexto sin onCheckoutOrder
        if (closeNow) await onCloseOrder(order.id, zeroReason.trim())
        for (const p of paymentsPayload) {
          await onCreatePayment({
            owner_id: order.owner_id,
            order_id: order.id,
            amount: p.amount,
            method: p.method,
            reference: p.reference,
          })
        }
        if (payload.issue_internal_document) {
          await onIssueInternalDoc(order.id, order.owner_name)
        }
      }
    }, closeNow
      ? (paymentsPayload.length ? "Venta facturada y cobrada." : "Venta confirmada.")
      : `Cobro registrado (${paymentsPayload.length} ${paymentsPayload.length === 1 ? "medio" : "medios"}).`)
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

  return (
    <>
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="m-auto max-h-none w-[min(96vw,1160px)] max-w-none overflow-hidden rounded-2xl border bg-white text-slate-900 shadow-2xl backdrop:bg-slate-950/40 backdrop:backdrop-blur-[3px]">
      <div className="flex max-h-[92dvh] flex-col text-sm">
        {/* ENCABEZADO */}
        <header className="flex shrink-0 items-start gap-3 border-b px-4 py-4 sm:px-6">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <Receipt size={21}/>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={"rounded-full px-2.5 py-0.5 text-xs font-semibold " + (
                isClosed ? "bg-teal-100 text-teal-900" : isOpen ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700"
              )}>
                {statusLabel}
              </span>
              <span className={"text-xs font-medium " + kindBadge}>{kindLabel}</span>
              {!isVoid && (!isOpen || order.payment_status !== "unpaid") && (
                <span className={"rounded-full px-2.5 py-0.5 text-xs font-medium " + payBadge}>{payLabel}</span>
              )}
            </div>
            <h1 id={idPrefix + "-title"} className="mt-1 truncate text-lg font-semibold tracking-tight sm:text-xl">
              {order.owner_id ? (
                <Link to={"/clientes/" + order.owner_id} onClick={() => ref.current.close()}
                  className="text-teal-900 hover:underline">
                  {order.owner_name}
                </Link>
              ) : (
                <span className="text-slate-900">{order.owner_name || "Consumidor final"}</span>
              )}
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
                : `Comanda abierta ${formatDateTime(order.created_at)}`}
              {order.surgery_type_name && ` · ${order.surgery_type_name}`}
              {order.veterinarian_name && ` · ${order.veterinarian_name}`}
            </p>
          </div>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={19}/></button>
        </header>

        {/* CUERPO UNIFICADO EN 2 COLUMNAS SIN PESTAÑAS */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-50/50 px-4 py-5 sm:px-6">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start">
            {/* COLUMNA IZQUIERDA: 1) ÍTEMS Y DESCUENTOS + 2) MEDIOS DE PAGO */}
            <div className="min-w-0 space-y-4">
              {/* BLOQUE 1: ÍTEMS Y DESCUENTOS */}
              <section aria-labelledby={idPrefix + "-sec-items"} className="space-y-4 rounded-xl border bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Receipt size={17} className="text-teal-700"/>
                    <h2 id={idPrefix + "-sec-items"} className="text-base font-semibold text-slate-900">
                      Ítems y descuentos
                    </h2>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {order.lines.length}
                    </span>
                  </div>
                  {isOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowDiscountForm(v => !v)
                        if (!discountItemId && discountItems.length) {
                          setDiscountItemId(discountItems[0].id)
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100">
                      <Percent size={13}/>
                      {showDiscountForm ? "Ocultar descuento" : "Aplicar descuento"}
                    </button>
                  )}
                </div>

                {isOpen && order.accepted_estimate_id && !order.lines.length && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-xs text-teal-950">
                    <div>
                      <p className="font-semibold">Esta cirugía tiene un presupuesto aceptado ({ars(order.accepted_estimate_total)}).</p>
                      <p className="text-teal-800">Podés importar sus líneas y luego ajustar cantidades, insumos o descuentos.</p>
                    </div>
                    <button type="button" disabled={busy} className="primary py-1.5 text-xs"
                      onClick={() => runAction(() => onImportEstimate(order.id), "Líneas importadas del presupuesto aceptado.")}>
                      Importar presupuesto
                    </button>
                  </div>
                )}

                {/* Tabla de renglones */}
                <div tabIndex={0} role="region" aria-label={"Renglones de la " + documentLabel}
                  className="overflow-x-auto rounded-xl border">
                  <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-600">
                      <tr className="border-b">
                        <th scope="col" className="px-3 py-2.5">Ítem</th>
                        <th scope="col" className="px-3 py-2.5">Rubro</th>
                        <th scope="col" className="px-3 py-2.5 text-right">Cant.</th>
                        <th scope="col" className="px-3 py-2.5 text-right">P. unit.</th>
                        <th scope="col" className="px-3 py-2.5 text-right">Subtotal</th>
                        {isOpen && <th scope="col" className="px-3 py-2.5 text-right">Quitar</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {order.lines.map(l => {
                        const isDisc = Boolean(l.is_discount || Number(l.unit_price) < 0)
                        const [kLabel, kBadge] = itemBadge(l)
                        return (
                          <tr key={l.id} className={isDisc ? "bg-emerald-50/50" : ""}>
                            <th scope="row" className="px-3 py-2.5 font-normal">
                              <p className={`flex items-center gap-1.5 font-medium ${isDisc ? "text-emerald-950" : "text-slate-900"}`}>
                                {isDisc && <Tag size={12} className="shrink-0 text-emerald-700"/>}
                                {l.description}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                <span className="font-mono">{l.item_code}</span> · Cargó {l.added_by_name}
                              </p>
                            </th>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <span className={"inline-block rounded-full px-2 py-0.5 text-[11px] font-medium " + kBadge}>
                                {kLabel}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{Number(l.quantity)}</td>
                            <td className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${isDisc ? "text-emerald-800" : ""}`}>
                              {ars(l.unit_price)}
                            </td>
                            <td className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums ${isDisc ? "text-emerald-900" : "text-slate-900"}`}>
                              {ars(l.subtotal)}
                            </td>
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
                        )
                      })}
                      {!order.lines.length && (
                        <tr>
                          <td colSpan={isOpen ? 6 : 5} className="px-4 py-6 text-center text-slate-500">
                            Todavía no hay ítems cargados en esta {documentLabel}.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Formulario inline de descuento (cuando está desplegado y abierta) */}
                {isOpen && showDiscountForm && (
                  <form onSubmit={handleAddDiscount}
                    className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-950">
                        <Percent size={14}/>Aplicar ítem de descuento
                      </h3>
                      {!discountItems.length && (
                        <Link to="/catalogo" onClick={() => ref.current.close()}
                          className="text-xs font-semibold text-teal-800 hover:underline">
                          Crear descuentos en Catálogo →
                        </Link>
                      )}
                    </div>

                    {!discountItems.length ? (
                      <p className="text-xs text-emerald-900">
                        Todavía no tenés ítems de descuento en el catálogo. Crealos en <strong>Catálogo → Nuevo descuento</strong> (ej. 10% OFF en Productos).
                      </p>
                    ) : (
                      <>
                        <div className="grid gap-2.5 sm:grid-cols-[1.3fr_1fr_130px]">
                          <div>
                            <label htmlFor={idPrefix + "-disc-item"} className="block text-[11px] font-medium text-emerald-950">
                              Regla de descuento
                            </label>
                            <select
                              id={idPrefix + "-disc-item"}
                              required
                              className="field py-1.5 text-xs"
                              value={discountItemId}
                              onChange={e => setDiscountItemId(e.target.value)}>
                              <option value="">Seleccionar descuento…</option>
                              {discountItems.map(d => {
                                const prev = computeDiscountPreview(d, order.lines)
                                return (
                                  <option key={d.id} value={d.id}>
                                    {d.name} ({formatDiscountRule(d)})
                                    {prev.amount > 0 ? ` → −${ars(prev.amount)}` : ""}
                                  </option>
                                )
                              })}
                            </select>
                          </div>
                          <div>
                            <label htmlFor={idPrefix + "-disc-desc"} className="block text-[11px] font-medium text-emerald-950">
                              Descripción en comprobante
                            </label>
                            <input
                              id={idPrefix + "-disc-desc"}
                              required
                              className="field py-1.5 text-xs"
                              value={discountDesc}
                              onChange={e => setDiscountDesc(e.target.value)}
                              placeholder="Ej. 10% OFF en Productos"
                            />
                          </div>
                          <div>
                            <label htmlFor={idPrefix + "-disc-amt"} className="block text-[11px] font-medium text-emerald-950">
                              Importe (ARS)
                            </label>
                            <input
                              id={idPrefix + "-disc-amt"}
                              required
                              type="number"
                              step="0.01"
                              min="0.01"
                              max={total > 0 ? total : undefined}
                              className="field py-1.5 text-xs tabular-nums"
                              value={discountAmount}
                              onChange={e => setDiscountAmount(e.target.value)}
                            />
                          </div>
                        </div>

                        {selectedDiscountItem && (
                          <p className="text-xs text-emerald-900">
                            {selectedDiscountItem.discount_percent != null
                              ? discountPreview.hasMatchingItems
                                ? <>Calculado automáticamente: <strong>{Number(selectedDiscountItem.discount_percent)}%</strong> sobre <strong>{discountPreview.scopeLabel}</strong> ({ars(discountPreview.base)}) = <strong>−{ars(discountPreview.amount)}</strong>.</>
                                : <span className="text-amber-900">No hay ítems de tipo <strong>{discountPreview.scopeLabel}</strong> cargados en esta comanda. Agregalos primero o ingresá un monto manual.</span>
                              : <>Descuento fijo preconfigurado ({ars(selectedDiscountItem.current_price)}). Podés ajustar el monto si hace falta.</>}
                          </p>
                        )}

                        <div className="flex justify-end gap-2">
                          <button type="button" className="secondary py-1.5 text-xs"
                            onClick={() => setShowDiscountForm(false)}>
                            Cancelar
                          </button>
                          <button type="submit" disabled={busy || !discountItemId || Number(discountAmount || 0) <= 0}
                            className="primary bg-emerald-700 py-1.5 text-xs hover:bg-emerald-800 disabled:opacity-50">
                            <Tag size={13}/>Aplicar descuento
                          </button>
                        </div>
                      </>
                    )}
                  </form>
                )}

                {/* Agregar producto / servicio / insumo */}
                {isOpen && (
                  <form onSubmit={handleAddLine} className="grid gap-2.5 rounded-xl border bg-slate-50/80 p-3.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                      Agregar producto, insumo o servicio
                    </h3>
                    <div className="grid gap-2.5 sm:grid-cols-[1fr_84px_125px]">
                      <div className="sm:col-span-full">
                        <SearchPicker
                          id={idPrefix + "-add-item"}
                          label="Artículo del catálogo"
                          placeholder="Buscar consulta, farmacia, vacuna, alimento, estudio…"
                          options={regularItems.map(it => {
                            const [badgeLabel] = itemBadge(it)
                            return {
                              id: it.id,
                              title: it.name,
                              detail: `${badgeLabel} · ${it.code} · ${ars(it.current_price)}`,
                              keywords: [it.code, badgeLabel, itemKindLabels[it.kind]?.[0] || it.kind].filter(Boolean).join(" "),
                            }
                          })}
                          value={itemId}
                          onChange={selectCatalogItem}
                        />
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
                      <button type="submit" disabled={busy || !itemId} className="secondary py-1.5 text-xs font-semibold text-teal-800 disabled:opacity-50">
                        <Plus size={14}/>Agregar ítem
                      </button>
                    </div>
                  </form>
                )}
              </section>

              {/* BLOQUE 2: MEDIOS DE PAGO (ABAJO DE LOS ÍTEMS) */}
              <section aria-labelledby={idPrefix + "-sec-pay"} className="space-y-4 rounded-xl border bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wallet size={17} className="text-teal-700"/>
                    <h2 id={idPrefix + "-sec-pay"} className="text-base font-semibold text-slate-900">
                      Medios de pago
                    </h2>
                  </div>
                  {balance > 0 && !isVoid && (
                    <span className="text-xs text-slate-600">
                      Podés dividir el cobro en uno o varios medios
                    </span>
                  )}
                </div>

                {/* Señas quirúrgicas disponibles */}
                {isCashier && !isVoid && balance > 0 && !!order.available_deposits.length && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
                    <p className="font-semibold text-slate-950">Señas quirúrgicas disponibles para aplicar</p>
                    {order.available_deposits.map(dep => (
                      <div key={dep.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2">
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

                {/* Saldos a favor del cliente */}
                {isCashier && !isVoid && balance > 0 && !!usableCredits.length && (
                  <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/60 p-3.5 text-xs">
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

                {/* Editor multimedio */}
                {isCashier && !isVoid && balance > 0 ? (
                  <div className="space-y-3">
                    <PaymentSplitsEditor
                      rows={paymentRows}
                      setRows={setPaymentRows}
                      balance={balance}
                      idPrefix={idPrefix + "-split"}
                      disabled={busy}
                    />
                    {isClosed && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={busy || overpaid || !plannedPayments.length}
                          onClick={() => handleCheckout({ closeNow: false, withPayments: true })}
                          className="primary disabled:opacity-50">
                          <Wallet size={15}/>
                          Registrar cobro ({ars(plannedTotal)})
                        </button>
                      </div>
                    )}
                  </div>
                ) : !isVoid && balance === 0 && total > 0 ? (
                  <p className="rounded-xl border border-teal-100 bg-teal-50/50 px-3.5 py-2.5 text-xs font-medium text-teal-900">
                    Esta {documentLabel} está completamente saldada.
                  </p>
                ) : null}

                {/* Pagos ya imputados */}
                {!!order.allocations.length && (
                  <div className="space-y-2 border-t pt-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Pagos y señas imputados
                    </h3>
                    <div className="divide-y rounded-xl border text-xs">
                      {order.allocations.map(a => {
                        const reversed = Boolean(a.reversed_at)
                        return (
                          <div key={a.id} className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 ${reversed ? "bg-slate-50 text-slate-500" : ""}`}>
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
                                <p className="mt-0.5 text-[11px] text-red-700">
                                  Revertido ({formatDateTime(a.reversed_at)}): {a.reversal_reason}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2.5">
                              <strong className={`text-sm tabular-nums ${reversed ? "line-through" : "text-slate-900"}`}>
                                {ars(a.amount)}
                              </strong>
                              {isCashier && !reversed && (
                                <button type="button" disabled={busy} className="secondary py-1 text-xs text-red-700"
                                  onClick={() => setReasonModal({
                                    title: a.payment_kind === "deposit" ? "Revertir seña aplicada" : "Revertir cobro aplicado",
                                    summary: `${a.payment_method} · ${ars(a.amount)}${a.payment_reference ? ` · Ref: ${a.payment_reference}` : ""}`,
                                    description: "El importe volverá a figurar como saldo pendiente en esta operación y quedará disponible en el pago original del cliente.",
                                    placeholder: "Ej. Se cargó con otro medio de pago o importe incorrecto.",
                                    confirmLabel: "Revertir cobro",
                                    icon: "revert",
                                    onConfirm: async reason => {
                                      await onReverseAllocation(a.payment_id, a.id, reason)
                                      setNotice("Imputación revertida.")
                                    },
                                  })}>
                                  <RotateCcw size={12}/>Revertir
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </section>
            </div>

            {/* COLUMNA DERECHA (STICKY): RESUMEN + ACCIÓN DE FACTURAR + COMPROBANTES */}
            <aside className="min-w-0 divide-y rounded-xl border bg-white p-4 sm:p-5 lg:sticky lg:top-0">
              {/* RESUMEN ECONÓMICO Y ACCIÓN PRINCIPAL */}
              <section aria-labelledby={idPrefix + "-sec-summary"} className="space-y-4 pb-5">
                <h2 id={idPrefix + "-sec-summary"} className="text-base font-semibold text-slate-900">
                  Resumen de la {documentLabel}
                </h2>

                <dl className="space-y-2 text-sm">
                  <div className="flex items-center justify-between text-slate-600">
                    <dt>Subtotal consumos</dt>
                    <dd className="tabular-nums font-medium text-slate-900">{ars(subtotalBeforeDiscounts)}</dd>
                  </div>
                  {discountTotal > 0 && (
                    <div className="flex items-center justify-between text-emerald-800">
                      <dt>Descuentos</dt>
                      <dd className="tabular-nums font-semibold">−{ars(discountTotal)}</dd>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between border-t pt-2.5">
                    <dt className="font-semibold text-slate-900">Total</dt>
                    <dd className="text-2xl font-bold tabular-nums text-slate-950">{ars(total)}</dd>
                  </div>
                  {order.accepted_estimate_total !== null && (
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <dt>Presupuesto aceptado</dt>
                      <dd className="tabular-nums">
                        {ars(order.accepted_estimate_total)}
                        {Number(order.estimate_diff) !== 0 && (
                          <span className={Number(order.estimate_diff) > 0 ? " ml-1 font-semibold text-amber-800" : " ml-1 font-semibold text-teal-800"}>
                            ({Number(order.estimate_diff) > 0 ? "+" : ""}{ars(order.estimate_diff)})
                          </span>
                        )}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <dt>Cobrado / aplicado</dt>
                    <dd className="tabular-nums font-medium text-slate-900">{ars(order.allocated_total)}</dd>
                  </div>
                  <div className={`flex items-center justify-between rounded-xl px-3 py-2.5 ${
                    balance > 0 ? "bg-amber-50 text-amber-950" : "bg-teal-50 text-teal-950"
                  }`}>
                    <dt className="text-xs font-semibold uppercase tracking-wide">Saldo pendiente</dt>
                    <dd className="text-base font-bold tabular-nums">{ars(balance)}</dd>
                  </div>
                </dl>

                {/* Facturar y cobrar (Comanda abierta) */}
                {isOpen && isCashier && (
                  <div className="space-y-3 border-t pt-4">
                    {total === 0 ? (
                      <div>
                        <label htmlFor={idPrefix + "-zero"} className="block text-xs font-medium text-amber-900">
                          Motivo de cierre sin cargo (obligatorio)
                        </label>
                        <input id={idPrefix + "-zero"} className="field mt-1 text-xs"
                          value={zeroReason} onChange={e => setZeroReason(e.target.value)}
                          placeholder="Ej. Control postoperatorio incluido en cirugía"/>
                      </div>
                    ) : (
                      <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                        <input type="checkbox" checked={autoIssueDoc} onChange={e => setAutoIssueDoc(e.target.checked)}
                          className="mt-0.5 size-4 shrink-0 rounded"/>
                        <span>Emitir <strong>Comprobante interno X</strong> al facturar</span>
                      </label>
                    )}

                    <button
                      type="button"
                      disabled={busy || (plannedPayments.length > 0 && overpaid)}
                      onClick={() => handleCheckout({ closeNow: true, withPayments: plannedPayments.length > 0 })}
                      className="primary w-full justify-center py-2.5 text-sm font-semibold disabled:opacity-50">
                      <Check size={16}/>
                      {busy
                        ? "Procesando…"
                        : total === 0
                          ? "Cerrar comanda sin cargo"
                          : plannedPayments.length > 0
                            ? `Facturar y cobrar ${ars(plannedTotal)}`
                            : "Facturar (saldo pendiente)"}
                    </button>

                    {total > 0 && plannedPayments.length > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCheckout({ closeNow: true, withPayments: false })}
                        className="secondary w-full justify-center text-xs">
                        Facturar sin cobrar ahora (dejar en cuenta)
                      </button>
                    )}
                  </div>
                )}

                {/* Cobro rápido cuando ya es Venta cerrada con saldo */}
                {isClosed && isCashier && balance > 0 && (
                  <div className="border-t pt-4">
                    <button
                      type="button"
                      disabled={busy || overpaid || !plannedPayments.length}
                      onClick={() => handleCheckout({ closeNow: false, withPayments: true })}
                      className="primary w-full justify-center py-2.5 text-sm font-semibold disabled:opacity-50">
                      <Wallet size={16}/>
                      {busy ? "Registrando…" : `Cobrar ${ars(plannedTotal)}`}
                    </button>
                  </div>
                )}
              </section>

              {/* COMPROBANTES */}
              <section aria-labelledby={idPrefix + "-sec-docs"} className="space-y-4 pt-5">
                <div className="flex items-center gap-2">
                  <FileText size={17} className="text-teal-700"/>
                  <h2 id={idPrefix + "-sec-docs"} className="text-base font-semibold text-slate-900">
                    Comprobantes
                  </h2>
                </div>

                {/* Comprobante interno X */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                      Comprobante interno X
                    </h3>
                    <span className="text-[11px] font-medium text-amber-800">No válido como factura</span>
                  </div>

                  {order.active_internal_document ? (
                    <div className="space-y-2.5 rounded-xl border border-teal-200 bg-teal-50/40 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold text-teal-900">
                          {order.active_internal_document.series} · Nº {order.active_internal_document.number}
                        </span>
                        <strong className="tabular-nums text-teal-950">
                          {ars(order.active_internal_document.total)}
                        </strong>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {order.active_internal_document.recipient} · {formatDateTime(order.active_internal_document.issued_at)}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button type="button" className="secondary py-1 text-xs"
                          onClick={() => printInternalDocument(order, order.active_internal_document)}>
                          <Printer size={13}/>Imprimir X
                        </button>
                        {isAdmin && (
                          <button type="button" disabled={busy} className="secondary py-1 text-xs text-red-700"
                            onClick={() => setReasonModal({
                              title: "Anular comprobante interno X",
                              summary: `${order.active_internal_document.series} · Nº ${order.active_internal_document.number} · ${ars(order.active_internal_document.total)}`,
                              description: "El comprobante quedará registrado como anulado en la auditoría y podrás emitir uno nuevo si corresponde.",
                              placeholder: "Ej. Cambio de destinatario o error de emisión.",
                              confirmLabel: "Anular comprobante X",
                              icon: "warning",
                              onConfirm: async reason => {
                                await onVoidInternalDoc(order.id, order.active_internal_document.id, reason)
                                setNotice("Comprobante interno anulado.")
                              },
                            })}>
                            Anular X
                          </button>
                        )}
                      </div>
                    </div>
                  ) : isClosed && isCashier ? (
                    <button type="button" disabled={busy} className="secondary w-full justify-center py-2 text-xs font-semibold text-teal-800"
                      onClick={() => runAction(() => onIssueInternalDoc(order.id, order.owner_name), "Comprobante interno X emitido.")}>
                      <FileCheck2 size={14}/>Emitir Comprobante interno X
                    </button>
                  ) : (
                    <p className="rounded-lg border bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      Se habilita al facturar la comanda (o automáticamente si dejás tildada la opción arriba).
                    </p>
                  )}
                </div>

                {/* Factura fiscal externa ARCA */}
                <div className="space-y-2.5 border-t pt-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Factura fiscal (ARCA)
                  </h3>
                  {order.active_sales_invoice ? (
                    <div className="space-y-1.5 rounded-xl border bg-slate-50 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-slate-900">
                          {order.active_sales_invoice.kind} {order.active_sales_invoice.point_of_sale}-{order.active_sales_invoice.number}
                        </strong>
                        <strong className="tabular-nums">{ars(order.active_sales_invoice.total)}</strong>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        CUIT: {order.active_sales_invoice.issuer_tax_id} · {order.active_sales_invoice.issued_on}
                      </p>
                      {order.active_sales_invoice.external_ref && (
                        <p className="text-[11px] text-slate-600">CAE / Ref.: {order.active_sales_invoice.external_ref}</p>
                      )}
                      {isAdmin && (
                        <button type="button" disabled={busy} className="secondary mt-1 py-1 text-xs text-red-700"
                          onClick={() => setReasonModal({
                            title: "Anular registro de factura fiscal",
                            summary: `${order.active_sales_invoice.kind} ${order.active_sales_invoice.point_of_sale}-${order.active_sales_invoice.number}`,
                            description: "Anula el registro interno en VetLine para poder cargar la factura corregida.",
                            placeholder: "Ej. Número o CAE cargado con error.",
                            confirmLabel: "Anular registro",
                            icon: "warning",
                            onConfirm: async reason => {
                              await onVoidInvoice(order.id, order.active_sales_invoice.id, reason)
                              setNotice("Registro de factura anulado.")
                            },
                          })}>
                          Anular registro
                        </button>
                      )}
                    </div>
                  ) : isClosed && isCashier ? (
                    <details className="group rounded-xl border bg-slate-50/70">
                      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-semibold text-slate-700 hover:text-teal-800">
                        <span>Registrar factura externa</span>
                        <ChevronDown size={14} className="transition-transform group-open:rotate-180"/>
                      </summary>
                      <form onSubmit={handleRegisterInvoice} className="grid gap-2.5 border-t bg-white p-3 text-xs">
                        <div>
                          <label htmlFor={idPrefix + "-inv-cuit"} className="block font-medium">CUIT emisor</label>
                          <input id={idPrefix + "-inv-cuit"} name="issuer_tax_id" required className="field py-1.5 text-xs"
                            placeholder="30-71122334-9"/>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label htmlFor={idPrefix + "-inv-kind"} className="block font-medium">Tipo</label>
                            <select id={idPrefix + "-inv-kind"} name="kind" className="field py-1.5 text-xs" defaultValue="FC-B">
                              <option>FC-B</option>
                              <option>FC-C</option>
                              <option>FC-A</option>
                            </select>
                          </div>
                          <div>
                            <label htmlFor={idPrefix + "-inv-pos"} className="block font-medium">Pto. venta</label>
                            <input id={idPrefix + "-inv-pos"} name="point_of_sale" required className="field py-1.5 text-xs"
                              defaultValue="0001"/>
                          </div>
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
                        <button type="submit" disabled={busy} className="secondary w-full justify-center py-1.5 text-xs">
                          Guardar factura fiscal
                        </button>
                      </form>
                    </details>
                  ) : (
                    <p className="text-xs text-slate-500">Disponible una vez confirmada la venta.</p>
                  )}
                </div>
              </section>
            </aside>
          </div>
        </div>

        {/* PIE */}
        <footer className="shrink-0 space-y-2 border-t bg-white px-4 py-3 sm:px-6">
          {error && <p role="alert" className="text-xs font-medium text-red-700">{error}</p>}
          {notice && <p role="status" className="text-xs font-medium text-teal-800">{notice}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && !isVoid && (
              <button type="button" disabled={busy} className="secondary text-xs text-red-700"
                onClick={() => setReasonModal({
                  title: isClosed ? "Anular venta" : "Anular comanda",
                  summary: `${order.owner_name} · Total ${ars(order.total)}`,
                  description: "La operación pasará a Anuladas con el motivo guardado en auditoría. Requiere no tener cobros ni comprobantes vigentes.",
                  placeholder: "Ej. Operación duplicada o cancelada por el cliente.",
                  confirmLabel: `Anular ${documentLabel}`,
                  icon: "warning",
                  onConfirm: async reason => {
                    await onVoidOrder(order.id, reason)
                    setNotice(isClosed ? "Venta anulada." : "Comanda anulada.")
                  },
                })}>
                <AlertTriangle size={14}/>Anular {documentLabel}
              </button>
            )}
            <button type="button" className="secondary ml-auto" onClick={() => ref.current.close()}>Cerrar</button>
          </div>
        </footer>
      </div>
    </dialog>

    {reasonModal && (
      <ReasonConfirmDialog
        {...reasonModal}
        close={() => setReasonModal(null)}
      />
    )}
    </>
  )
}
