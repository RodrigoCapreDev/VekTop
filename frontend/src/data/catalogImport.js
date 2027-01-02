export const catalogColumns = {
  codigo: ["Código", "codigo", "cod", "sku", "id", "articulo", "nro", "codigo_articulo"],
  nombre: [
    "Nombre / Descripción",
    "nombre",
    "descripcion",
    "producto",
    "detalle",
    "prestacion",
    "servicio",
    "item",
    "medicamento",
    "alimento",
    "vacuna",
    "estudio",
    "practica",
    "maniobra",
  ],
  rubro: ["Rubro", "rubro", "categoria", "familia", "seccion", "grupo", "linea"],
  unidad: ["Unidad", "unidad", "presentacion", "envase", "medida", "u_medida"],
  precio: [
    "Precio (ARS)",
    "precio",
    "precio_venta",
    "precio_unitario",
    "precio_publico",
    "pvp",
    "valor",
    "importe",
    "arancel",
    "tarifa",
    "lista",
  ],
  tipo: ["Tipo", "tipo", "clase"],
  porcentaje: ["% Descuento", "porcentaje", "descuento", "dto", "pct"],
  aplica_sobre: ["Aplica sobre", "aplica_sobre", "alcance"],
}

export const mainCatalogKeys = ["codigo", "nombre", "rubro", "unidad", "precio"]
export const advancedCatalogKeys = ["tipo", "porcentaje", "aplica_sobre"]

const normalizeHeader = value =>
  String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")

export function guessCatalogMapping(headers) {
  const result = {}
  const used = new Set()
  for (const key of Object.keys(catalogColumns)) {
    const aliases = new Set([key, ...catalogColumns[key]].map(normalizeHeader))
    const matches = headers.filter(h => !used.has(h) && aliases.has(normalizeHeader(h)))
    if (matches.length === 1) {
      result[key] = matches[0]
      used.add(matches[0])
    }
  }
  return result
}

export const catalogTemplateCsv = "\uFEFFcodigo;nombre;rubro;unidad;precio\r\n"

export const catalogExampleCsv =
  catalogTemplateCsv +
  [
    "CONS-001;Consulta clínica general;Consultas;consulta;18000",
    "MAN-001;Curación y vendaje simple;Maniobras;maniobra;12000",
    "QX-001;Ovariohisterectomía canina;Cirugías;procedimiento;95000",
    "LAB-001;Hemograma completo;Laboratorio;estudio;22000",
    "VAC-001;Vacuna séxtuple canina;Vacunas;dosis;24000",
    "FARM-001;Amoxicilina + Clavulánico 250mg x 10 comp;Farmacia;caja;14500",
    "ALIM-001;Alimento balanceado adulto 15 kg;Alimentos;bolsa;58000",
  ].join("\r\n")

export function downloadCsvFile(name, data) {
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" }))
  link.download = name + ".csv"
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
