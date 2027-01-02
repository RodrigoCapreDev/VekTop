import { useEffect, useState } from "react"

const key = "vetline.refresh"
const base = import.meta.env?.VITE_API_URL || ""

function apiUrl(path) {
  const [route, query] = path.split("?")
  return base + "/api/" + route.replace(/\/+$/, "") + "/" + (query ? "?" + query : "")
}

async function request(path, body, token, method = body ? "POST" : "GET") {
  const isForm = body instanceof FormData
  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      ...(!isForm && { "Content-Type": "application/json" }),
      ...(token && { Authorization: "Bearer " + token }),
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  }).catch(() => { throw new Error("No pudimos conectar con la clínica.") })
  if (response.status === 204) return null
  if (response.status === 400 && response.headers.get("content-type")?.includes("application/json")) {
    const errors = await response.json()
    const first = value => typeof value === "string"
      ? value
      : value && typeof value === "object"
        ? Object.values(value).map(first).find(Boolean)
        : ""
    throw new Error(first(errors) || "Revisá los datos ingresados.")
  }
  if (response.status === 401) throw Object.assign(new Error("Revisá tu correo y contraseña."), { status: 401 })
  if (response.status === 403) throw new Error("Revisá los permisos y la sede activa con administración.")
  if (response.status === 429) throw new Error("Demasiados intentos. Probá en un minuto.")
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
    throw new Error("No pudimos completar la solicitud.")
  return response.json()
}

// Only reference lists can outlive a request. Never cache clinical or financial data.
const references = new Set(["rooms", "veterinarians", "shifts"])
let session

function rememberAccess(current, token) {
  current.access = token
  // exp only schedules renewal. Django still validates every authenticated request.
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
    current.renewAt = JSON.parse(atob(payload)).exp * 1000 - 30000
  } catch {
    current.renewAt = 0
  }
  return token
}

function ensureCurrent(current) {
  if (current !== session || current.refresh !== sessionStorage.getItem(key)) {
    throw new Error("Sesión finalizada.")
  }
}

function getAccess(current) {
  if (current.access && Date.now() < current.renewAt) return current.access
  if (!current.renewal) {
    current.renewal = request("auth/refresh", { refresh: current.refresh })
      .then(({ access }) => {
        ensureCurrent(current)
        return rememberAccess(current, access)
      })
      .finally(() => { current.renewal = null })
  }
  return current.renewal
}

async function send(current, path, body, method) {
  const access = await getAccess(current)
  ensureCurrent(current)
  try {
    const data = await request(path, body, access, method)
    ensureCurrent(current)
    return data
  } catch (error) {
    ensureCurrent(current)
    if (error.status !== 401) throw error
    if (current.access === access) current.access = null
    if (method !== "GET") throw error
    const fresh = await getAccess(current)
    ensureCurrent(current)
    const data = await request(path, body, fresh, method)
    ensureCurrent(current)
    return data
  }
}

export async function authenticatedRequest(path, body, method = body ? "POST" : "GET") {
  const refresh = sessionStorage.getItem(key)
  if (!refresh) throw new Error("Volvé a iniciar sesión.")
  if (session?.refresh !== refresh) session = { refresh, cache: new Map() }
  const current = session
  const cache = current.cache
  if (method !== "GET") {
    cache.clear()
    try {
      return await send(current, path, body, method)
    } finally {
      cache.clear()
    }
  }
  if (!references.has(path)) return send(current, path, body, method)
  const saved = cache.get(path)
  if (saved && Date.now() < saved.until) return saved.promise
  const entry = { until: Infinity }
  entry.promise = send(current, path, body, method).then(data => {
    entry.until = Date.now() + 30000
    return data
  }).catch(error => {
    if (cache.get(path) === entry) cache.delete(path)
    throw error
  })
  cache.set(path, entry)
  return entry.promise
}

export function useSession() {
  const [account, setAccount] = useState(null)
  const [loading, setLoading] = useState(() => !!sessionStorage.getItem(key))

  function logout() {
    session = null
    sessionStorage.removeItem(key)
    setAccount(null)
  }

  async function login(credentials) {
    const tokens = await request("auth/login", credentials)
    const profile = await request("clinic", null, tokens.access)
    sessionStorage.setItem(key, tokens.refresh)
    session = { refresh: tokens.refresh, cache: new Map() }
    rememberAccess(session, tokens.access)
    setAccount(profile)
  }

  async function sync(values) {
    const refresh = sessionStorage.getItem(key)
    if (!refresh) return
    try {
      const profile = await authenticatedRequest("clinic", values, values ? "PUT" : "GET")
      if (refresh === sessionStorage.getItem(key)) setAccount(profile)
    } catch (error) {
      if (!values && refresh === sessionStorage.getItem(key)) logout()
      throw error
    }
  }

  useEffect(() => {
    const check = () => sync().catch(() => {}).finally(() => setLoading(false))
    check()
    const timer = setInterval(check, 240000)
    return () => clearInterval(timer)
  }, [])

  function updateProfile(user) {
    setAccount(current => current?.user_id === user.id
      ? { ...current, user: user.full_name, email: user.email }
      : current)
  }

  return { account, loading, login, logout, savePractice: sync, updateProfile }
}
