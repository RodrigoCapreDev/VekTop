import { siteLink } from "../domains"
import PageSurface from "../components/layout/PageSurface"
import React, { useState } from "react"
import { ArrowLeft, Eye, EyeOff } from "lucide-react"
import BrandLogo from "../components/Brand"

export default function LoginPage({ login }) {
  const [visible, show] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError("")
    try {
      await login(Object.fromEntries(new FormData(event.currentTarget)))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return <main className="flex min-h-dvh flex-col justify-between gap-8 bg-gradient-to-b from-teal-50 to-white p-6 text-sm">
    <a href={siteLink("web", "/")} className="flex w-fit items-center gap-2 text-slate-600"><ArrowLeft size={16}/>Volver al inicio</a>
    <PageSurface as="form" className="text-slate-900 mx-auto grid w-full max-w-md gap-5" onSubmit={submit}>
      <a href={siteLink("web", "/")} className="mx-auto inline-flex rounded-md">
        <BrandLogo variant="vertical" className="h-auto w-44" />
      </a>
      <h1 className="text-center text-2xl font-semibold">Ingresá a tu clínica</h1>
      <label>Correo electrónico<input className="field" type="email" name="email" autoComplete="username" required/></label>
      <label>Contraseña
        <span className="relative block">
          <input required className="field pr-10" type={visible ? "text" : "password"} name="password" autoComplete="current-password"/>
          <button type="button" className="absolute inset-y-0 right-3" aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
            onClick={() => show(!visible)}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
        </span>
      </label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? "Ingresando…" : "Iniciar sesión"}</button>
    </PageSurface>
    <footer className="text-center text-xs text-slate-600">Toda tu veterinaria conectada.</footer>
  </main>
}
