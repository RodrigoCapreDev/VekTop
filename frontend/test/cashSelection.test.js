import test from "node:test"
import assert from "node:assert/strict"
import { externalCloseNotice, pickOpenSession } from "../src/data/cashSelection.js"

test("keeps pinned register when a colleague opens a newer one", () => {
  const caja1 = { id: "s1", name: "Caja 1", status: "open", is_previous_day: false }
  const caja2 = { id: "s2", name: "Caja 2", status: "open", is_previous_day: false }

  // Initially only Caja 1 is open -> resolves to Caja 1.
  const first = pickOpenSession([caja1], null, true)
  assert.equal(first.id, "s1")

  // Colleague opens Caja 2; backend returns newest first ([Caja 2, Caja 1]).
  // Because Caja 1 was pinned in selectedId, active register must stay Caja 1.
  const afterColleagueOpens = pickOpenSession([caja2, caja1], first.id, true)
  assert.equal(afterColleagueOpens.id, "s1")
})

test("prefers today's open daily register over previous-day overdue when unpinned", () => {
  const yesterday = { id: "old", name: "Caja 1", status: "open", is_previous_day: true }
  const today = { id: "new", name: "Caja 2", status: "open", is_previous_day: false }

  assert.equal(pickOpenSession([yesterday, today], null, true).id, "new")
  assert.equal(pickOpenSession([yesterday, today], "old", true).id, "old")
})

test("notifies when active register is closed from another session, but not when closed locally", () => {
  const prev = { id: "s1", name: "Caja 1" }
  const next = { id: "s2", name: "Caja 2", status: "open" }
  const allSessions = [
    { id: "s1", name: "Caja 1", status: "closed" },
    next,
  ]

  assert.match(
    externalCloseNotice(prev, next, allSessions, null, "daily"),
    /Se cerró Caja 1 desde otra sesión\. Ahora estás operando en Caja 2\./,
  )
  assert.match(
    externalCloseNotice(prev, null, allSessions, null, "daily"),
    /Se cerró Caja 1 desde otra sesión\. No hay otra caja diaria abierta\./,
  )
  assert.match(
    externalCloseNotice(prev, next, allSessions, null, "periodic"),
    /Se cerró Caja 1 desde otra sesión\. Ahora estás viendo Caja 2\./,
  )
  assert.equal(externalCloseNotice(prev, next, allSessions, "s1", "daily"), "")
  assert.equal(externalCloseNotice(prev, { id: "s1", name: "Caja 1" }, allSessions, null, "daily"), "")
})
