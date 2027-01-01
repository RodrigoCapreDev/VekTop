// A background update must never replace a form or change its selected register.
export function watchVisible(load, failed, initial = true, intervalMs = 15000) {
  let active = true
  let pending = false
  let deferred = false
  const safe = () => !document.hidden && !document.querySelector("dialog[open]")

  async function check(first = false) {
    if (!active || pending) return
    if (!first && !safe()) {
      deferred = true
      return
    }
    pending = true
    deferred = false
    try {
      const apply = await load()
      if (!active || !apply) return
      if (first || safe()) apply()
      else deferred = true
    } catch (error) {
      if (active) failed(error, first)
    } finally {
      pending = false
    }
  }

  const resume = () => { if (!document.hidden) check() }
  const closed = () => { if (deferred) resume() }
  if (initial) check(true)
  const timer = setInterval(resume, intervalMs)
  document.addEventListener("visibilitychange", resume)
  document.addEventListener("close", closed, true)
  window.addEventListener("online", resume)
  return () => {
    active = false
    clearInterval(timer)
    document.removeEventListener("visibilitychange", resume)
    document.removeEventListener("close", closed, true)
    window.removeEventListener("online", resume)
  }
}
