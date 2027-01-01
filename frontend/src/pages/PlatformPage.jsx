import { siteLink } from "../domains"
import React, { useEffect, useState } from "react"
import PageSurface from "../components/layout/PageSurface"
import ClinicImports from "./ClinicImports"
import { ArrowLeft, Building2, Check, ChevronRight, Copy, LogOut, Plus, Search, ShieldCheck, Users } from "lucide-react"

const root = (import.meta.env.VITE_API_URL || "") + "/api/platform/"
const key = "vetline.platform"
const statuses = ["Activa", "Pendiente", "Suspendida"]
const colors = {
  Activa: "bg-teal-50 text-teal-800",
  Pendiente: "bg-amber-50 text-amber-900",
  Suspendida: "bg-rose-50 text-rose-800",
}
const date = value => new Date(value).toLocaleDateString("es-AR")
const fields = [
  ["name", "Nombre de la clínica"], ["locality", "Localidad"], ["address", "Dirección"],
  ["phone", "Teléfono"], ["timezone", "Zona horaria", "America/Argentina/Buenos_Aires"],
  ["plan", "Plan (opcional)"], ["full_name", "Responsable"], ["email", "Correo del administrador"],
]
const panel = "rounded-2xl border bg-white shadow-sm"
const heading = "text-xl font-semibold tracking-tight"
const subtle = "text-sm text-slate-600"

function Status({ value }) {
  return <span className={"inline-flex rounded-full px-2.5 py-1 text-xs font-medium " + colors[value]}>{value}</span>
}

function Directory({ rows, open }) {
  const [query, search] = useState("")
  const [filter, select] = useState("")
  const visible = rows.filter(row => (!filter || row.status === filter) &&
    [row.name, row.locality, row.full_name, row.email].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">Clínicas</h1>
      <button className="primary" onClick={() => open("new")}><Plus size={17}/>Nueva clínica</button>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[["Clínicas", rows.length], ["Activas", rows.filter(r => r.status === "Activa").length],
        ["Por activar", rows.filter(r => r.status === "Pendiente").length],
        ["Usuarios habilitados", rows.reduce((sum, r) => sum + (r.status === "Activa" ? r.users : 0), 0)]]
        .map(([title, count], i) => <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4" key={title}>
          <div className="hidden rounded-xl bg-teal-50 p-2 text-teal-800 sm:block">
            {i === 3 ? <Users size={21}/> : i === 1 ? <Check size={21}/> : i === 2 ? <ShieldCheck size={21}/> : <Building2 size={21}/>}
          </div>
          <div><p className={subtle}>{title}</p><strong className="text-2xl font-semibold">{count}</strong></div>
        </div>)}
    </div>
    <section className="overflow-hidden rounded-xl border">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <label className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-md">
          <Search size={18} className="shrink-0 text-slate-500"/>
          <input type="search" className="field mt-0!" aria-label="Buscar clínica" placeholder="Clínica, localidad o responsable" value={query} onChange={e => search(e.target.value)}/>
        </label>
        <div className="flex flex-wrap gap-1">
          {["", ...statuses].map(s => <button key={s} aria-pressed={s === filter} onClick={() => select(s)}
            className="rounded-lg px-2 py-1.5 text-sm text-slate-600 hover:bg-slate-50 aria-pressed:bg-teal-50 aria-pressed:font-medium aria-pressed:text-teal-900">{s || "Todas"}</button>)}
        </div>
      </div>
      <div className="hidden grid-cols-[1.4fr_1.3fr_1fr_1fr_1fr_20px] gap-3 border-t bg-slate-50 px-5 py-2.5 text-xs font-medium text-slate-600 md:grid">
        <span>Clínica</span><span>Responsable</span><span>Plan</span><span>Estado</span><span>Alta</span>
      </div>
      {visible.map(r => <button key={r.id} onClick={() => open(r.id)}
        className="grid w-full grid-cols-[1fr_auto] items-center gap-3 border-t px-5 py-4 text-left text-sm hover:text-teal-800 focus-visible:outline-teal-600 md:grid-cols-[1.4fr_1.3fr_1fr_1fr_1fr_20px]">
        <span className="min-w-0 break-words font-semibold">{r.name}<span className={"block font-normal " + subtle}>{r.locality}</span></span>
        <span className="hidden min-w-0 break-words md:block">{r.full_name || "Sin responsable"}<span className="block truncate text-xs text-slate-500">{r.email}</span></span>
        <span className="hidden break-words md:block">{r.plan || "Sin asignar"}</span>
        <span><Status value={r.status}/></span>
        <span className="hidden md:block">{date(r.created)}</span><ChevronRight size={16} className="hidden md:block"/>
      </button>)}
      {!visible.length && <p className="border-t p-8 text-center text-sm text-slate-600">{rows.length ? "No hay coincidencias." : "Creá la primera clínica para empezar."}</p>}
    </section>
  </>
}

function Editor({ clinic, save, busy }) {
  const [review, setReview] = useState(null)
  const [defer, setDefer] = useState(false)
  const inputs = clinic ? fields.slice(0, 6) : fields
  return <section className="space-y-5">
    <h1 className={heading}>{clinic ? "Editar clínica" : review ? "Revisá el alta" : "Nueva clínica"}</h1>
    <form onSubmit={e => {
      e.preventDefault()
      const data = Object.fromEntries(new FormData(e.currentTarget))
      if (clinic) save({ ...data, action: "edit" })
      else setReview(data)
    }} hidden={!!review}>
      <div className="grid gap-4 sm:grid-cols-2">
        {inputs.map(([name, label, initial]) => <label key={name}>{label}
          <input className="field" name={name} required={name !== "plan"} type={name === "email" ? "email" : "text"}
            defaultValue={clinic?.[name] ?? initial}/>
        </label>)}
      </div>
      <div className="mt-5 flex justify-end"><button className="primary" disabled={busy}>{clinic ? "Guardar cambios" : "Revisar alta"}</button></div>
    </form>
    {review && <>
      <dl className="grid gap-4 sm:grid-cols-2">{inputs.map(([name, label]) => <div key={name}>
        <dt className={subtle}>{label}</dt><dd className="break-words font-medium">{review[name] || "Sin asignar"}</dd>
      </div>)}</dl>
      <label className="flex items-center gap-2"><input type="checkbox" checked={defer} onChange={e => setDefer(e.target.checked)}/>Migrar datos antes de generar la invitación</label>
      <p className={subtle}>{defer ? "Cuando termines la migración, generá el enlace desde la ficha de la clínica." : "La clínica queda pendiente hasta que el responsable active su cuenta. Compartí el enlace que se generará al confirmar."}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button className="secondary" disabled={busy} onClick={() => setReview(null)}>Corregir</button>
        <button className="primary" disabled={busy} onClick={() => save({...review, defer_invitation: defer})}>Crear clínica</button>
      </div>
    </>}
  </section>
}

function Invitation({ link, emailed }) {
  const [copied, setCopied] = useState(false)
  return <section className="space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-4">
    <p className="font-semibold">{emailed ? "Invitación enviada por correo" : "Invitación lista para compartir"}</p>
    <p>{emailed
      ? "También podés copiar el enlace de respaldo y compartirlo únicamente con el responsable. Dura 48 horas, se usa una vez y se oculta al salir de esta ficha."
      : "Enviá este enlace únicamente al responsable. Dura 48 horas, se usa una vez y se oculta al salir de esta ficha."}</p>
    <div className="flex flex-wrap gap-2">
      <input readOnly value={link} aria-label="Enlace de activación" className="field flex-1" onFocus={e => e.target.select()}/>
      <button className="secondary" onClick={async e => {
        const input = e.currentTarget.previousElementSibling
        try { await navigator.clipboard.writeText(link); setCopied(true) }
        catch { input.select() }
      }}><Copy size={16}/>{copied ? "Copiado" : "Copiar enlace"}</button>
    </div>
  </section>
}

function Detail({ clinic, edit, save, busy, migrate }) {
  const [confirm, setConfirm] = useState(false)
  const pending = clinic.status === "Pendiente"
  const suspend = clinic.status === "Activa"
  const action = pending ? "invite" : suspend ? "suspend" : "resume"
  const title = pending ? (clinic.expires ? "Renovar invitación" : "Generar invitación") : suspend ? "Suspender clínica" : "Reactivar clínica"
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center gap-3">
      <h1 className={heading + " break-words"}>{clinic.name}</h1><Status value={clinic.status}/>
      <button className="secondary sm:ml-auto" onClick={edit}>Editar datos</button>
      {clinic.status !== "Suspendida" && <button className="primary" disabled={busy} onClick={migrate}>Migración de datos</button>}
      <button className="secondary" onClick={() => setConfirm(true)}>{title}</button>
    </div>
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {[...fields.slice(1), ["users", "Usuarios activos"], ["created", "Alta"]].map(([name, label]) => <div key={name}>
        <dt className={subtle}>{label}</dt><dd className="break-words font-medium">{name === "created" ? date(clinic.created) : clinic[name] === "" ? "Sin asignar" : clinic[name]}</dd>
      </div>)}
    </dl>
    {pending && <p className="text-amber-900">Invitación {!clinic.expires ? "pendiente de generar" : Date.parse(clinic.expires) < Date.now() ? "vencida" : "válida hasta el " + new Date(clinic.expires).toLocaleString("es-AR")}</p>}
    {confirm && <form className="space-y-3 rounded-xl bg-slate-50 p-4" onSubmit={e => {
      e.preventDefault()
      save({ action, reason: new FormData(e.currentTarget).get("reason") })
    }}>
      <p>{pending ? (clinic.expires ? "El enlace anterior dejará de funcionar." : "El enlace será válido durante 48 horas.") : suspend ? "Todos los usuarios perderán el acceso, incluso con sesiones abiertas." : "Los usuarios habilitados recuperarán el acceso."}</p>
      {suspend && <label className="block">Motivo de suspensión<input className="field" name="reason" required maxLength={300}/></label>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="secondary" onClick={() => setConfirm(false)}>Cancelar</button>
        <button className="primary" disabled={busy}>Confirmar</button>
      </div>
    </form>}
    <h2 className="border-t pt-4 text-base font-semibold">Actividad administrativa</h2>
    {!clinic.events.length && <p className={subtle}>Sin movimientos registrados.</p>}
    {clinic.events.map((event, i) => <div key={i} className="flex flex-wrap justify-between gap-2 break-words">
      <div><b>{event.action}</b> · {event.actor}<p>{event.reason}</p></div>
      <time className={subtle}>{new Date(event.created_at).toLocaleString("es-AR")}</time>
    </div>)}
  </section>
}

export default function PlatformPage({ activate }) {
  const [token, setToken] = useState(() => activate ? "" : sessionStorage.getItem(key))
  const [requiresCode, setRequiresCode] = useState(false)
  const [rows, setRows] = useState(null)
  const [clinic, setClinic] = useState(null)
  const [editing, setEditing] = useState(false)
  const [migrating, setMigrating] = useState(false)
  const [inviteInfo, setInviteInfo] = useState(null)
  const [activationPreview, setActivationPreview] = useState(null)
  const [activatedKind, setActivatedKind] = useState("clinic")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)

  function logout() {
    sessionStorage.removeItem(key)
    setToken("")
    setMigrating(false)
    setRequiresCode(false)
    setClinic(null)
    setRows(null)
    setEditing(false)
    setInviteInfo(null)
    setError("")
  }

  async function request(path, body) {
    const multipart = body instanceof FormData
    const res = await fetch(root + path + "/", {
      method: body ? "POST" : "GET",
      headers: { ...(!multipart && {"Content-Type": "application/json"}), ...(token && {Authorization: "Platform " + token}) },
      body: multipart ? body : body && JSON.stringify(body),
    })
    if (res.status === 403 && token) {
      logout()
      throw Error("La sesión venció. Ingresá nuevamente.")
    }
    if (res.status === 429) throw Error("Demasiados intentos. Esperá un minuto.")
    if (!res.headers.get("content-type")?.includes("application/json")) throw Error("El servicio no está disponible.")
    const data = await res.json()
    if (!res.ok) throw Error(Object.values(data).flat()[0] || "Revisá los datos.")
    return data
  }

  async function run(task) {
    if (busy) return
    setBusy(true)
    setError("")
    try { await task() }
    catch (err) { setError(err instanceof TypeError ? "No pudimos conectar con el servidor." : err.message) }
    finally { setBusy(false) }
  }

  function open(id) {
    run(async () => {
      if (id && id !== "new") setClinic(await request("clinics/" + id))
      else {
        if (!id) setRows(await request("clinics"))
        setClinic(null)
      }
      setInviteInfo(null)
      setEditing(id === "new")
    })
  }

  useEffect(() => {
    if (token) open()
  }, [token])

  useEffect(() => {
    if (!activate) return
    const raw = location.hash.slice(1)
    if (!raw) return
    let active = true
    request("activate/preview", { token: raw })
      .then(info => { if (active) setActivationPreview(info) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [activate])

  function save(data) {
    run(async () => {
      const result = await request(clinic ? "clinics/" + clinic.id : "clinics", data)
      if (result.token) {
        setInviteInfo({
          link: new URL(siteLink("panel", "/activar"), location.origin).href + "#" + result.token,
          emailed: Boolean(result.email_queued),
        })
      }
      setEditing(false)
      setClinic(await request("clinics/" + (clinic?.id || result.id)))
    })
  }

  function submit(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    run(async () => {
      if (activate) {
        if (values.password !== values.repeat) throw Error("Las contraseñas no coinciden.")
        const result = await request("activate", { password: values.password, token: location.hash.slice(1) })
        history.replaceState(null, "", location.pathname)
        setActivatedKind(result.kind || "clinic")
        setDone(true)
      } else {
        const result = await request("login", values)
        if (result.requires_code) return setRequiresCode(true)
        sessionStorage.setItem(key, result.token)
        setToken(result.token)
      }
    })
  }

  const warning = error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>
  if (!token) return <main className="grid min-h-dvh place-items-center bg-slate-100 p-4 text-sm text-slate-900">
    <PageSurface as="form" className="w-full max-w-md space-y-4" onSubmit={submit}>
      <div className="flex items-center gap-2 font-semibold text-teal-800"><ShieldCheck/> VetLine</div>
      <h1 className={heading}>
        {done
          ? (activatedKind === "team" ? "Cuenta activada" : "Clínica activada")
          : activate
            ? (activationPreview?.kind === "team"
                ? `Sumate a ${activationPreview.clinic_name}`
                : activationPreview?.clinic_name
                  ? `Activá ${activationPreview.clinic_name}`
                  : "Activá tu cuenta")
            : "Administración general"}
      </h1>
      {activate && !done && activationPreview && (
        <p className={subtle}>
          {activationPreview.full_name} · {activationPreview.role_label} ({activationPreview.email})
        </p>
      )}
      {done ? <a href={siteLink("panel", "/login")} className="primary">Ir al ingreso de la clínica</a> : <>
        {!activate && <label className="block">Correo del operador<input className="field" type="email" name="email" autoComplete="username" required/></label>}
        <label className="block">{activate ? "Nueva contraseña" : "Contraseña"}
          <input className="field" name="password" type="password" required minLength={activate ? 8 : 1} maxLength={128} autoComplete={activate ? "new-password" : "current-password"}/>
          {activate && <span className="mt-1 block text-xs text-slate-600">Mínimo 8 caracteres, una mayúscula y un símbolo (ej. ! @ # . - _).</span>}
        </label>
        {activate ? <label className="block">Repetir contraseña<input className="field" type="password" name="repeat" autoComplete="new-password" required/></label>
          : requiresCode && <label className="block">Código del autenticador<input className="field" name="code" autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required/></label>}
        {warning}
        <button className="primary w-full" disabled={busy}>
          {activate ? (activationPreview?.kind === "team" ? "Activar mi cuenta" : "Activar clínica") : "Ingresar"}
        </button>
      </>}
    </PageSurface>
  </main>

  return <div className="min-h-dvh bg-slate-100 text-sm text-slate-900">
    <header className="border-b bg-white">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-4 sm:px-8">
        <ShieldCheck className="text-teal-700"/><strong className="text-lg text-teal-900">VetLine</strong>
        <span className="hidden border-l pl-3 sm:block">Administración general</span>
        <button disabled={busy} className="secondary ml-auto" onClick={() => run(async () => {
          try { await request("logout", {}) } finally { logout() }
        })}><LogOut size={15}/>Salir</button>
      </div>
    </header>
    <div className="mx-auto max-w-7xl p-2 sm:p-4 xl:p-6">
      <PageSurface className="space-y-5">
      {!migrating && (clinic || editing) && <button disabled={busy} className="flex items-center gap-2 font-medium text-teal-800" onClick={() => {
        if (editing && clinic) { setEditing(false); setError("") }
        else open()
      }}><ArrowLeft size={16}/>{editing && clinic ? "Volver a la ficha" : "Clínicas"}</button>}
      {warning}
      {inviteInfo && !migrating && <Invitation key={inviteInfo.link} link={inviteInfo.link} emailed={inviteInfo.emailed}/>}
      {migrating ? <ClinicImports {...{clinic, request, run, busy}} back={() => run(async () => {
        setClinic(await request("clinics/" + clinic.id))
        setMigrating(false)
      })}/> : editing ? <Editor {...{clinic, save, busy}}/> : clinic ?
        <Detail key={clinic.status + clinic.events.length} {...{clinic, save, busy}} edit={() => setEditing(true)} migrate={() => { setError(""); setMigrating(true) }}/>
        : rows ? <Directory {...{rows, open}}/> : error ? <button className="secondary" onClick={() => open()}>Reintentar</button>
        : <div aria-label="Cargando clínicas" className="h-56 animate-pulse rounded-2xl bg-white"/>}
      </PageSurface>
    </div>
  </div>
}
