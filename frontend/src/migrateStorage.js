// Migrate only this app's keys on the original origin, before React reads the session.
function migrate(storage, pattern) {
  for (const key of Object.keys(storage)) {
    if (!pattern.test(key)) continue
    const next = key.replace(/^vektop/, "vetline")
    if (storage.getItem(next) === null) storage.setItem(next, storage.getItem(key))
    storage.removeItem(key)
  }
}

try {
  migrate(sessionStorage, /^vektop\.(refresh$|platform$|active(?:Daily|Periodic)Cash\.)/)
  migrate(localStorage, /^vektop(?:\.agenda\.|-weekly-shifts-v1$)/)
} catch {
  // Browsers can block or limit storage.
}
