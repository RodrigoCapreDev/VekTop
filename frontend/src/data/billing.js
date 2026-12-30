export const ars = value =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 2,
    minimumFractionDigits: Number(value || 0) % 1 === 0 ? 0 : 2,
  }).format(Number(value || 0))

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
}

export const orderKindLabels = {
  counter: ["Mostrador", "bg-violet-50 text-violet-900"],
  consultation: ["Consulta", "bg-teal-50 text-teal-800"],
  surgery: ["Cirugía", "bg-sky-50 text-sky-900"],
}

export const orderStatusStyles = {
  open: ["Abierta", "bg-amber-100 text-amber-900"],
  closed: ["Cerrada", "bg-slate-100 text-slate-700"],
  void: ["Anulada", "bg-red-100 text-red-800"],
}

export const paymentStatusStyles = {
  paid: ["Saldada", "bg-emerald-100 text-emerald-800"],
  partial: ["Pago parcial", "bg-amber-100 text-amber-900"],
  unpaid: ["Pendiente", "bg-rose-100 text-rose-800"],
  no_charge: ["Sin cargo", "bg-slate-100 text-slate-700"],
  void: ["Anulada", "bg-red-100 text-red-800"],
}

export const paymentMethods = [
  "Efectivo",
  "Transferencia",
  "Débito",
  "Crédito",
  "Mercado Pago",
]
