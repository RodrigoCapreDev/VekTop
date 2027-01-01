import { useEffect, useState } from "react"

const key = "vetline.refresh"
const base = import.meta.env.VITE_API_URL || ""

function apiUrl(path) {
  const [route, query] = path.split("?")
  return base + "/api/" + route.replace(/\/+$/, "") + "/" + (query ? "?" + query : "")
}

async function request(path, body, token, method = body ? "POST" : "GET") {
  const response = await fetch(apiUrl(path), {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: "Bearer " + token }),
    },
    body: body && JSON.stringify(body),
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
  if (response.status === 401) throw new Error("Revisá tu correo y contraseña.")
  if (response.status === 403) throw new Error("Revisá los permisos y la sede activa con administración.")
  if (response.status === 429) throw new Error("Demasiados intentos. Probá en un minuto.")
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json"))
    throw new Error("No pudimos completar la solicitud.")
  return response.json()
}

export async function authenticatedRequest(path, body, method) {
  const refresh = sessionStorage.getItem(key)
  if (!refresh) throw new Error("Volvé a iniciar sesión.")
  const { access } = await request("auth/refresh", { refresh })
  if (refresh !== sessionStorage.getItem(key)) throw new Error("Sesión finalizada.")
  return request(path, body, access, method)
}

export function useSession() {
  const [account, setAccount] = useState(null)
  const [loading, setLoading] = useState(() => !!sessionStorage.getItem(key))

  function logout() {
    sessionStorage.removeItem(key)
    setAccount(null)
  }

  async function login(credentials) {
    const tokens = await request("auth/login", credentials)
    const profile = await request("clinic", null, tokens.access)
    sessionStorage.setItem(key, tokens.refresh)
    setAccount(profile)
  }

  async function sync(values) {
    const refresh = sessionStorage.getItem(key)
    if (!refresh) return
    try {
      const { access } = await request("auth/refresh", { refresh })
      if (refresh !== sessionStorage.getItem(key)) return
      const profile = await request("clinic", values, access, values ? "PUT" : "GET")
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
