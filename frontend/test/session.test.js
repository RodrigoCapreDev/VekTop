import test from "node:test"
import assert from "node:assert/strict"
import { authenticatedRequest as api } from "../src/useSession.js"

function fixture(t, name) {
  const calls = []
  let refresh = name
  let rejectNext = false
  let clock = Date.now()
  t.mock.method(Date, "now", () => clock)
  const previous = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage")
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: () => refresh } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "sessionStorage", previous)
    else delete globalThis.sessionStorage
  })
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const path = url.slice(5, -1)
    calls.push(path)
    if (path === "auth/refresh") {
      const payload = Buffer.from(JSON.stringify({ exp: Math.floor(clock / 1000) + 300 })).toString("base64url")
      return Response.json({ access: "test." + payload + "." + calls.length })
    }
    assert.match(options.headers.Authorization, /^Bearer test/)
    if (rejectNext) {
      rejectNext = false
      return new Response(null, { status: 401 })
    }
    return Response.json({ path })
  })
  return {
    calls,
    advance(ms) { clock += ms },
    switchAccount() { refresh += "-other" },
    unauthorized() { rejectNext = true },
  }
}

test("concurrent requests share a refresh, including after expiry", async t => {
  const f = fixture(t, "parallel")
  const batch = () => Promise.all(["orders", "payments", "clients", "items", "cash-sessions", "home"].map(path => api(path)))
  await batch()
  await batch()
  assert.equal(f.calls.filter(p => p === "auth/refresh").length, 1)
  f.advance(301000)
  await batch()
  assert.equal(f.calls.filter(p => p === "auth/refresh").length, 2)
})

test("reference lists expire and are invalidated by writes and account changes", async t => {
  const f = fixture(t, "cache")
  await Promise.all([api("rooms"), api("rooms")])
  await api("rooms")
  await api("patients")
  await api("patients")
  assert.deepEqual(f.calls, ["auth/refresh", "rooms", "patients", "patients"])
  f.advance(31000)
  await api("rooms")
  await api("appointments", {})
  await api("rooms")
  f.switchAccount()
  await api("rooms")
  assert.deepEqual(f.calls.slice(4), ["rooms", "appointments", "rooms", "auth/refresh", "rooms"])
})

test("an unauthorized read retries once, a payment is never replayed", async t => {
  const f = fixture(t, "retry")
  f.unauthorized()
  await api("home")
  assert.deepEqual(f.calls, ["auth/refresh", "home", "auth/refresh", "home"])
  f.unauthorized()
  await assert.rejects(api("payments", { amount: "100" }), { status: 401 })
  assert.equal(f.calls.filter(p => p === "payments").length, 1)
})

test("pending renewal cannot send a request after switching users", async t => {
  const f = fixture(t, "switch")
  const pending = api("patients")
  f.switchAccount()
  await assert.rejects(pending, /Sesión finalizada/)
  assert.deepEqual(f.calls, ["auth/refresh"])
})
