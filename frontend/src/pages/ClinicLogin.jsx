import React, { useState } from "react"
import { Link } from "react-router-dom"
import { Brand } from "../components/layout/Sidebar"
import { ClinicForm } from "./ClinicSettings"

async function request(path, method, token, data) {
  const base = import.meta.env.VITE_API_URL || ""
  const response = await fetch(base + "/api/" + path + "/", {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: "Bearer " + token }),
    },
    body: data && JSON.stringify(data),
  })
  if (response.status === 401) throw new Error(token ? "Sesión vencida. Volvé a ingresar." : "Revisá tu correo y contraseña.")
  if (response.status === 403) throw new Error("Verificá los permisos y que haya una única sede activa.")
  if (response.status === 429) throw new Error("Demasiados intentos. Probá en un minuto.")
  if (!response.ok || !response.headers.get("Content-Type")?.includes("application/json"))
    throw new Error("La cuenta no está disponible. Verificá el backend y la base de datos.")
  return response.json()
}

export default function ClinicLogin() {
  const [session, setSession] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function login(e) {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      const credentials = Object.fromEntries(new FormData(e.currentTarget))
      const tokens = await request("auth/login", "POST", null, credentials)
      const clinic = await request("clinic", "GET", tokens.access)
      setSession({ clinic, tokens })
    } catch (err) {
      setError(err instanceof TypeError ? "No pudimos contactar al servidor." : err.message)
    } finally {
      setBusy(false)
    }
  }
  async function save(data) {
    const { access } = await request("auth/refresh", "POST", null, {refresh: session.tokens.refresh})
    const clinic = await request("clinic", "PUT", access, data)
    setSession({ clinic, tokens: {...session.tokens, access} })
  }
  return <main className="grid min-h-dvh place-items-center bg-slate-50 p-4">
    <div className="grid w-full max-w-lg gap-5">
      <Brand/>
      {session ? <>
        <div className="flex justify-between gap-3">
          <h1 className="text-xl font-semibold">Configuración</h1>
          <button className="secondary" onClick={() => setSession(null)}>Cerrar sesión</button>
        </div>
        <p className="text-sm text-slate-600">{session.clinic.user} · Cuenta de clínica</p>
        <ClinicForm clinic={session.clinic} readOnly={session.clinic.role !== "admin"} save={save}/>
      </> : <form className="panel grid gap-4 text-sm" onSubmit={login}>
        <h1 className="text-xl font-semibold">Cuenta de clínica</h1>
        <label>Correo electrónico<input autoComplete="username" className="field" type="email" name="email" required/></label>
        <label>Contraseña<input autoComplete="current-password" className="field" type="password" name="password" required/></label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? "Ingresando…" : "Iniciar sesión"}</button>
        <Link to="/login" className="text-center text-teal-700">Volver a la demo</Link>
      </form>}
    </div>
  </main>
}
