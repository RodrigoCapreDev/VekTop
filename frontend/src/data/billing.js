export const ars = value =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
    minimumFractionDigits: Number(value || 0) % 1 === 0 ? 0 : 2,
  }).format(Number(value || 0))

export const roundMoney = value => Math.round((Number(value) || 0) * 100) / 100

export const formatDateTime = iso =>
  iso
    ? new Date(iso).toLocaleString("es-AR", {
        timeZone: "America/Argentina/Buenos_Aires",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : ""

export const localDayOf = iso => {
  if (!iso) return ""
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso))
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]))
  return `${map.year}-${map.month}-${map.day}`
}

export const itemKindLabels = {
  service: ["Servicio", "bg-teal-50 text-teal-800"],
  supply: ["Insumo", "bg-sky-50 text-sky-900"],
  product: ["Producto", "bg-amber-50 text-amber-900"],
  discount: ["Descuento", "bg-emerald-50 text-emerald-800"],
}

export const discountScopeLabels = {
  "": "Toda la venta",
  service: "Servicios",
  supply: "Insumos",
  product: "Productos",
}

export function formatDiscountRule(item) {
  if (!item || item.kind !== "discount") return ""
  const scope = discountScopeLabels[item.applies_to_kind || ""] || "Toda la venta"
  if (item.discount_percent != null && item.discount_percent !== "") {
    const pct = Number(item.discount_percent).toLocaleString("es-AR", { maximumFractionDigits: 2 })
    return `${pct}% OFF · ${scope}`
  }
  return `−${ars(item.current_price)} · ${scope}`
}

export function computeDiscountPreview(discountItem, lines, itemsById = null) {
  if (!discountItem) {
    return { base: 0, amount: 0, hasMatchingItems: false, scopeLabel: "Toda la venta" }
  }
  const targetKind = discountItem.applies_to_kind || ""
  const scopeLabel = discountScopeLabels[targetKind] || "Toda la venta"
  let base = 0
  for (const line of lines || []) {
    const qty = Number(line.quantity || 0)
    const price = Number(line.unit_price || 0)
    const sub = roundMoney(qty * price)
    if (sub <= 0) continue
    const lineKind = line.item_kind || itemsById?.get(line.item_id)?.kind || ""
    if (lineKind === "discount") continue
    if (targetKind && lineKind !== targetKind) continue
    base = roundMoney(base + sub)
  }
  if (discountItem.discount_percent != null && discountItem.discount_percent !== "") {
    const amount = roundMoney((base * Number(discountItem.discount_percent)) / 100)
    return { base, amount, hasMatchingItems: base > 0, scopeLabel }
  }
  const fixed = roundMoney(Math.abs(Number(discountItem.current_price || 0)))
  return { base, amount: fixed, hasMatchingItems: true, scopeLabel }
}

export const orderKindLabels = {
  counter: ["Mostrador", "text-slate-700"],
  consultation: ["Consulta", "text-slate-700"],
  surgery: ["Cirugía", "text-slate-700"],
}

export const orderSections = { open: "Comandas", closed: "Ventas", void: "Anuladas" }

export function ordersForSection(orders, status) {
  const rows = orders.filter(order => order.status === status)
  if (status === "closed") {
    rows.sort((a, b) => Date.parse(b.closed_at || b.created_at) - Date.parse(a.closed_at || a.created_at))
  }
  return rows
}

export const orderStatusStyles = {
  open: ["Comanda abierta", "text-amber-900"],
  closed: ["Venta", "text-teal-800"],
  void: ["Anulada", "text-slate-600"],
}

export const paymentStatusStyles = {
  paid: ["Saldada", "bg-teal-50 text-teal-800"],
  partial: ["Pago parcial", "bg-slate-100 text-slate-800"],
  unpaid: ["Pendiente", "bg-slate-100 text-slate-800"],
  no_charge: ["Sin cargo", "bg-slate-100 text-slate-700"],
  void: ["Anulada", "bg-slate-100 text-slate-600"],
}

export const paymentMethods = [
  "Efectivo",
  "Transferencia",
  "Débito",
  "Crédito",
  "Mercado Pago",
]

export const movementMethods = [
  "Efectivo",
  "Transferencia",
  "Mercado Pago",
  "Débito",
  "Crédito",
  "Cheque",
  "Otro",
]

export const movementCategories = {
  out: [
    "Proveedores / Mercadería",
    "Insumos médicos",
    "Servicios / Alquiler",
    "Limpieza / Mantenimiento",
    "Sueldos / Honorarios",
    "Impuestos / Comisiones",
    "Otro gasto",
  ],
  in: [
    "Refuerzo / Cambio",
    "Aporte / Capital",
    "Reintegro",
    "Otro ingreso",
  ],
}
