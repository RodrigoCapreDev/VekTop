import React, { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, Eye, EyeOff } from "lucide-react"
import DemoProfile, { agendaPath } from "../components/DemoProfile"
import { Brand } from "../components/layout/Sidebar"

export default function LoginPage({ profile, switchProfile }) {
  const [choice, setChoice] = useState(profile)
  const go = useNavigate()
  const [visible, show] = useState(false)
  const [help, setHelp] = useState(false)
  return <main className="flex min-h-dvh flex-col justify-between gap-8 bg-gradient-to-b from-teal-50 to-white p-6 text-sm">
    <Link to="/" className="flex w-fit items-center gap-2 text-slate-600"><ArrowLeft size={16}/>Volver al inicio</Link>
    <form className="panel mx-auto grid w-full max-w-md gap-5" onSubmit={e => {
      e.preventDefault()
      localStorage.setItem("rememberDemo", e.target.remember.checked ? "yes" : "no")
      switchProfile(choice)
      go(agendaPath(choice))
    }}>
      <Brand/>
      <h1 className="text-2xl font-semibold">Ingresá a tu clínica</h1>
      <Link className="secondary text-teal-800" to="/cuenta">Cuenta de clínica</Link>
      <p className="border-t pt-4 text-xs text-slate-600">O probá la demo con los datos ficticios precargados.</p>
      <DemoProfile value={choice} onChange={setChoice}/>
      <label>Correo electrónico<input className="field" type="email" required defaultValue="demo@vektop.example"/></label>
      <label>Contraseña
        <span className="relative block"><input required className="field pr-10" type={visible ? "text" : "password"} defaultValue="demo1234"/>
          <button type="button" className="absolute inset-y-0 right-3" aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
            onClick={() => show(!visible)}>{visible ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
        </span>
      </label>
      <div className="flex flex-wrap justify-between gap-2 text-xs">
        <label><input name="remember" type="checkbox" defaultChecked={localStorage.getItem("rememberDemo") === "yes"}/> Recordarme</label>
        <button className="text-teal-700" type="button" onClick={() => setHelp(!help)}>¿Olvidaste tu contraseña?</button>
      </div>
      {help && <p className="text-sm">Usá la contraseña de prueba demo1234.</p>}
      <button className="primary">Iniciar sesión</button>
      <p className="text-center text-slate-600">¿Todavía no tenés cuenta? <Link to="/agenda" className="text-teal-700">Solicitá una demo</Link></p>
    </form>
    <footer className="text-center text-xs text-slate-600">Vektop · Vet Knowledge Top</footer>
  </main>
}
