import test from "node:test"
import assert from "node:assert/strict"
import { guessCatalogMapping } from "../src/data/catalogImport.js"
import { itemBadge, itemCategories } from "../src/data/billing.js"

test("guessCatalogMapping detects common veterinary spreadsheet headers", () => {
  assert.deepEqual(
    guessCatalogMapping(["Producto", "Presentación", "Precio venta"]),
    { nombre: "Producto", unidad: "Presentación", precio: "Precio venta" },
  )

  assert.deepEqual(
    guessCatalogMapping(["Código", "Descripción", "Rubro", "Unidad", "Precio"]),
    {
      codigo: "Código",
      nombre: "Descripción",
      rubro: "Rubro",
      unidad: "Unidad",
      precio: "Precio",
    },
  )

  assert.deepEqual(
    guessCatalogMapping(["Estudio", "Categoría", "Arancel"]),
    { nombre: "Estudio", rubro: "Categoría", precio: "Arancel" },
  )
})

test("itemBadge resolves every veterinary rubro and falls back to kind", () => {
  for (const cat of itemCategories) {
    if (cat.key === "other") continue
    const [label] = itemBadge({ category: cat.key, kind: cat.kind })
    assert.equal(label, cat.label)
  }
  assert.equal(itemBadge({ item_category: "laboratory", item_kind: "service" })[0], "Laboratorio")
  assert.equal(itemBadge({ category: "other", kind: "product" })[0], "Producto")
  assert.equal(itemBadge({ item_kind: "supply" })[0], "Insumo")
})
