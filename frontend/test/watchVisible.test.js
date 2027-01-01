import test from "node:test"
import assert from "node:assert/strict"
import { watchVisible } from "../src/watchVisible.js"

function domEnv(t) {
  let hidden = false
  let dialogOpen = false
  const docTarget = new EventTarget()
  const winTarget = new EventTarget()

  const fakeDocument = {
    get hidden() { return hidden },
    querySelector(selector) {
      if (selector === "dialog[open]") return dialogOpen ? {} : null
      return null
    },
    addEventListener: (...args) => docTarget.addEventListener(...args),
    removeEventListener: (...args) => docTarget.removeEventListener(...args),
    dispatchEvent: event => docTarget.dispatchEvent(event),
  }
  const fakeWindow = {
    addEventListener: (...args) => winTarget.addEventListener(...args),
    removeEventListener: (...args) => winTarget.removeEventListener(...args),
    dispatchEvent: event => winTarget.dispatchEvent(event),
  }

  const prevDoc = Object.getOwnPropertyDescriptor(globalThis, "document")
  const prevWin = Object.getOwnPropertyDescriptor(globalThis, "window")
  Object.defineProperty(globalThis, "document", { configurable: true, value: fakeDocument })
  Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWindow })
  t.after(() => {
    if (prevDoc) Object.defineProperty(globalThis, "document", prevDoc)
    else delete globalThis.document
    if (prevWin) Object.defineProperty(globalThis, "window", prevWin)
    else delete globalThis.window
  })

  return {
    setHidden(next) {
      hidden = next
      fakeDocument.dispatchEvent(new Event("visibilitychange"))
    },
    setDialogOpen(next) {
      const wasOpen = dialogOpen
      dialogOpen = next
      if (wasOpen && !next) fakeDocument.dispatchEvent(new Event("close"))
    },
    online() {
      fakeWindow.dispatchEvent(new Event("online"))
    },
  }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 10))

test("pauses while a dialog is open and refreshes immediately when it closes", async t => {
  const env = domEnv(t)
  let loads = 0
  let applies = 0
  let releaseInFlight

  const stop = watchVisible(
    async () => {
      const n = ++loads
      if (n === 1) {
        await new Promise(resolve => { releaseInFlight = resolve })
      }
      return () => { applies += 1 }
    },
    () => assert.fail("unexpected failure"),
    false,
    30,
  )
  try {
    // First background tick starts while dialog is closed, then dialog opens mid-flight.
    await new Promise(resolve => setTimeout(resolve, 45))
    assert.equal(loads, 1)
    env.setDialogOpen(true)
    releaseInFlight()
    await flush()
    assert.equal(applies, 0, "must not apply while a dialog is open")

    // Further ticks while dialog remains open must not fetch or apply.
    await new Promise(resolve => setTimeout(resolve, 45))
    assert.equal(loads, 1)
    assert.equal(applies, 0)

    // Closing the dialog immediately triggers the deferred check and applies.
    env.setDialogOpen(false)
    await flush()
    assert.equal(loads, 2)
    assert.equal(applies, 1)
  } finally {
    stop()
  }
})

test("pauses while tab is hidden and refreshes on visibilitychange and online recovery", async t => {
  const env = domEnv(t)
  let loads = 0
  let applies = 0
  let failNext = true
  const failures = []

  const stop = watchVisible(
    async () => {
      loads += 1
      if (failNext) {
        failNext = false
        throw new Error("Sin red")
      }
      return () => { applies += 1 }
    },
    (err, first) => failures.push({ message: err.message, first }),
    true,
    1000,
  )
  try {
    await flush()
    assert.deepEqual(failures, [{ message: "Sin red", first: true }])
    assert.equal(applies, 0)

    // Recover on online event.
    env.online()
    await flush()
    assert.equal(loads, 2)
    assert.equal(applies, 1)

    // Hide then reveal tab triggers an immediate refresh.
    env.setHidden(true)
    await flush()
    assert.equal(loads, 2)
    env.setHidden(false)
    await flush()
    assert.equal(loads, 3)
    assert.equal(applies, 2)
  } finally {
    stop()
  }
})

test("disposing cancels late in-flight updates", async t => {
  domEnv(t)
  let release
  let applied = false

  const stop = watchVisible(
    async () => {
      await new Promise(resolve => { release = resolve })
      return () => { applied = true }
    },
    () => assert.fail("unexpected failure"),
    true,
    1000,
  )

  stop()
  release()
  await flush()
  assert.equal(applied, false)
})
