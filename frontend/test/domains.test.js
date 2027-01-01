import test from "node:test"
import assert from "node:assert/strict"
import { domainRedirect, siteLink } from "../src/domains.js"

function redirect(host, path) {
  return domainRedirect(host, new URL(path, "https://" + host))
}

test("los accesos anteriores llegan a su destino sin perder parámetros ni fragmentos", () => {
  for (const [path, dest] of [
    ["/login", "https://panel.vetline.app/login"],
    ["/caja?vista=open", "https://panel.vetline.app/caja?vista=open"],
    ["/activar#ejemplo", "https://panel.vetline.app/activar#ejemplo"],
    ["/plataforma", "https://admin.vetline.app/"],
  ]) {
    assert.equal(redirect("vetline.app", path), dest)
    assert.equal(redirect(new URL(dest).hostname, dest), null)
  }
})

test("las invitaciones se activan en el panel y las confirmaciones son públicas", () => {
  assert.equal(siteLink("panel", "/activar", "admin.vetline.app"), "https://panel.vetline.app/activar")
  assert.equal(redirect("panel.vetline.app", "/confirmar/test"), "https://vetline.app/confirmar/test")
  assert.equal(redirect("vetline.app", "/c/san-roque"), null)
})

test("cada raíz y las vistas previas se quedan en su dominio", () => {
  for (const host of ["vetline.app", "admin.vetline.app", "panel.vetline.app"]) {
    assert.equal(redirect(host, "/"), null)
  }
  for (const host of ["localhost", "vetline.pages.dev", "preview.vercel.app"]) {
    assert.equal(redirect(host, "/plataforma"), null)
    assert.equal(siteLink("panel", "/login", host), "/login")
  }
})
