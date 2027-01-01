import React, { useEffect, useRef, useState } from "react"
import { Copy, Mail, Pencil, Power, Send, UserPlus, Users, X } from "lucide-react"
import { authenticatedRequest as api } from "../useSession"
import { siteLink } from "../domains"
import LoadingState from "./LoadingState"

export const roles = { admin: "Administración", receptionist: "Recepción", veterinarian: "Profesional" }

function InviteNotice({ invite, onDismiss }) {
  const [copied, setCopied] = useState(false)
  return (
    <section className="mb-4 space-y-2 rounded-xl border border-teal-200 bg-teal-50/80 p-4 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-teal-950">
            {invite.emailed
              ? `Invitación enviada por correo a ${invite.name}`
              : `Invitación lista para compartir con ${invite.name}`}
          </p>
          <p className="mt-0.5 text-xs text-teal-900">
            {invite.emailed
              ? `Enviamos el acceso a ${invite.email}. El enlace dura 72 horas y se usa una sola vez; también podés copiarlo como respaldo.`
              : "El enlace dura 72 horas, es de un solo uso y se oculta al cerrar este aviso."}
          </p>
        </div>
        <button type="button" aria-label="Cerrar aviso" className="rounded-md p-1 text-teal-800 hover:bg-teal-100"
          onClick={onDismiss}><X size={16}/></button>
      </div>
      <div className="flex flex-wrap gap-2">
        <input readOnly value={invite.link} aria-label="Enlace de invitación"
          className="field mt-0! flex-1 bg-white text-xs" onFocus={e => e.target.select()}/>
        <button type="button" className="secondary" onClick={async e => {
          const input = e.currentTarget.previousElementSibling
          try { await navigator.clipboard.writeText(invite.link); setCopied(true) }
          catch { input.select() }
        }}><Copy size={15}/>{copied ? "Copiado" : "Copiar enlace"}</button>
      </div>
    </section>
  )
}

function UserDialog({ account, user, toggle, close, onSaved }) {
  const dialog = useRef(null)
  const [role, setRole] = useState(user.role || "receptionist")
  const [mode, setMode] = useState("invite")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const creating = !user.id
  const self = user.id === account.user_id
  const action = user.is_active ? "Desactivar" : "Activar"
  useEffect(() => { dialog.current.showModal() }, [])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const values = toggle ? { is_active: !user.is_active } : Object.fromEntries(new FormData(event.currentTarget))
    if (creating) {
      if (mode === "invite") {
        values.invite = true
        delete values.password
        delete values.confirm
      } else {
        if (values.password !== values.confirm) {
          setError("Las contraseñas no coinciden.")
          return
        }
        delete values.confirm
      }
    }
    setError("")
    setBusy(true)
    try {
      const updated = creating
        ? await api("clinic/users", values)
        : await api("clinic/users/" + user.id, values, "PATCH")
      const label = creating
        ? (mode === "invite" ? "Invitación generada" : "Usuario creado")
        : toggle
          ? (updated.is_active ? "Usuario activado" : "Usuario desactivado")
          : "Cambios guardados"
      onSaved(updated, label)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return <dialog ref={dialog} aria-labelledby="user-title" className="m-auto max-h-[90dvh] w-[min(34rem,94vw)] overflow-auto rounded-2xl border bg-white p-5 text-sm text-slate-900 shadow-xl backdrop:bg-slate-900/35"
    onCancel={e => { if (busy) e.preventDefault() }} onClose={close}>
    <header className="mb-5 flex items-center justify-between gap-3">
      <h2 id="user-title" className="text-xl font-semibold">{toggle ? action + " usuario" : creating ? "Nuevo usuario" : "Editar usuario"}</h2>
      <button type="button" aria-label="Cerrar" disabled={busy} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" onClick={close}><X size={17}/></button>
    </header>
    <form onSubmit={submit} onChange={() => setError("")}>
      {toggle ? <p className="break-words"><strong>{user.full_name}</strong> {user.is_active
        ? "perderá el acceso a la clínica. Se conservará su historial."
        : "volverá a tener acceso con el rol de " + roles[role] + "."}</p> :
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          <label>Nombre y apellido<input required name="full_name" className="field" maxLength={160} defaultValue={user.full_name}/></label>
          <label>Correo de acceso<input required name="email" type="email" autoComplete="off" className="field" maxLength={254} defaultValue={user.email}/></label>
          <label>Rol<select className="field" name="role" disabled={self || user.role === "veterinarian"} value={role} onChange={e => setRole(e.target.value)}>
            {Object.entries(roles).filter(([key]) => creating || key !== "veterinarian" || user.role === key)
              .map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          {role === "admin" && <p className="text-xs text-teal-800">Administración permite gestionar usuarios y editar los datos de la clínica.</p>}
          {role === "veterinarian" && (creating ? <div className="grid gap-3 rounded-xl bg-teal-50 p-3 sm:grid-cols-2">
            <label>Matrícula<input required name="license" maxLength={64} className="field"/></label>
            <label>Jurisdicción<input required name="jurisdiction" maxLength={100} className="field"/></label>
            <label className="sm:col-span-2">Especialidad (opcional)<input name="specialty" maxLength={120} className="field"/></label>
          </div> : <p className="text-xs text-slate-600">El rol está vinculado a la matrícula. Podés editar la especialidad en Profesionales.</p>)}
          {creating && <div className="grid gap-3 border-t pt-4">
            <div className="grid grid-cols-2 rounded-md bg-slate-100 p-1 text-xs font-medium">
              <button type="button" aria-pressed={mode === "invite"} onClick={() => { setMode("invite"); setError("") }}
                className="rounded px-2.5 py-1.5 text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                Invitar por correo
              </button>
              <button type="button" aria-pressed={mode === "password"} onClick={() => { setMode("password"); setError("") }}
                className="rounded px-2.5 py-1.5 text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-xs">
                Asignar contraseña
              </button>
            </div>
            {mode === "invite" ? (
              <p className="text-xs text-slate-600">
                Enviaremos un correo con un enlace de un solo uso (válido por 72 horas) para que elija su propia contraseña y active su cuenta.
              </p>
            ) : <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label>Contraseña<input required type="password" name="password" autoComplete="new-password" minLength={8} maxLength={128} className="field"/></label>
                <label>Repetir contraseña<input required type="password" name="confirm" autoComplete="new-password" className="field"/></label>
              </div>
              <p className="text-xs text-slate-600">Mínimo 8 caracteres, una mayúscula y un símbolo (ej. ! @ # . - _). La cuenta quedará activa de inmediato sin enviar correo.</p>
            </>}
          </div>}
        </fieldset>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
      <footer className="mt-5 flex flex-wrap justify-end gap-2 border-t pt-4">
        <button type="button" className="secondary" disabled={busy} onClick={close}>Cancelar</button>
        <button type="submit" disabled={busy} className={toggle && user.is_active ? "primary bg-red-700 hover:bg-red-800" : "primary"}>
          {busy ? "Guardando…" : toggle ? action : creating ? (mode === "invite" ? <><Send size={15}/>Enviar invitación</> : "Crear usuario") : "Guardar cambios"}
        </button>
      </footer>
    </form>
  </dialog>
}

export default function UserDirectory({ account, onUpdate }) {
  const [users, setUsers] = useState(null)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [role, setRole] = useState("")
  const [status, setStatus] = useState("")
  const [dialog, setDialog] = useState(null)
  const [result, setResult] = useState("")
  const [inviteNotice, setInviteNotice] = useState(null)
  const [resendingId, setResendingId] = useState(null)

  useEffect(() => {
    let active = true
    api("clinic/users").then(rows => { if (active) setUsers(rows) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [])

  function showInviteLink(payload) {
    if (!payload.invitation_token) return
    const link = new URL(siteLink("panel", "/activar"), location.origin).href + "#" + payload.invitation_token
    setInviteNotice({
      name: payload.full_name,
      email: payload.email,
      emailed: Boolean(payload.email_queued),
      link,
    })
  }

  function saved(user, message) {
    setUsers(prev => [...prev.filter(u => u.id !== user.id), user].sort((a,b) => a.full_name.localeCompare(b.full_name, "es")))
    if (!dialog.user.id) {
      setQuery("")
      setRole("")
      setStatus("")
    }
    showInviteLink(user)
    setResult(message + " · " + user.full_name)
    setDialog(null)
    onUpdate(user)
  }

  async function resendInvite(user) {
    setResendingId(user.id)
    setResult("")
    try {
      const updated = await api("clinic/users/" + user.id + "/invite", {})
      setUsers(prev => [...prev.filter(u => u.id !== updated.id), updated].sort((a, b) => a.full_name.localeCompare(b.full_name, "es")))
      showInviteLink(updated)
      setResult((updated.email_queued ? "Invitación reenviada" : "Nuevo enlace generado") + " · " + updated.full_name)
    } catch (err) {
      setResult(err.message)
    } finally {
      setResendingId(null)
    }
  }

  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>
  if (!users) return <LoadingState layout="list">Cargando usuarios…</LoadingState>
  const visible = users.filter(u => (!role || role === u.role) &&
    (!status || (status === "invited" ? Boolean(u.invitation_status) : status === String(u.is_active))) &&
    (u.full_name + " " + u.email).toLowerCase().includes(query.trim().toLowerCase()))

  return <section className="border-t pt-5 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Users size={20} className="text-teal-700"/>Usuarios de la clínica</h2>
      <button type="button" className="primary" onClick={() => setDialog({ user: {} })}><UserPlus size={16}/>Nuevo usuario</button>
    </header>
    <div className="my-4 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_auto_auto]">
      <input type="search" className="field col-span-2 sm:col-span-1" aria-label="Buscar usuarios" placeholder="Nombre o correo" value={query} onChange={e => setQuery(e.target.value)}/>
      <select className="field" aria-label="Rol" value={role} onChange={e => setRole(e.target.value)}>
        <option value="">Roles</option>
        {Object.entries(roles).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <select className="field" aria-label="Estado" value={status} onChange={e => setStatus(e.target.value)}>
        <option value="">Estados</option>
        <option value="true">Activos</option>
        <option value="invited">Invitación pendiente</option>
        <option value="false">Inactivos</option>
      </select>
    </div>
    {inviteNotice && <InviteNotice invite={inviteNotice} onDismiss={() => setInviteNotice(null)}/>}
    {result && !inviteNotice && <p role="status" className="mb-3 break-words rounded-lg bg-teal-50 p-3 text-teal-900">{result}</p>}
    <p className="mb-2 text-xs text-slate-600">{visible.length ? visible.length + " de " + users.length + " usuarios" : "Sin coincidencias"}</p>
    <ul>{visible.map(u => {
      const invited = Boolean(u.invitation_status)
      const badge = u.invitation_status === "pending"
        ? ["Invitación pendiente", "bg-amber-100 text-amber-900"]
        : u.invitation_status === "expired"
          ? ["Invitación vencida", "bg-rose-100 text-rose-800"]
          : u.is_active
            ? ["Activo", "bg-emerald-100 text-emerald-900"]
            : ["Inactivo", "bg-slate-200 text-slate-700"]
      return <li key={u.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t py-3 md:grid-cols-[minmax(0,1fr)_8.5rem_9.5rem_auto] md:gap-3">
        <div className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-1">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-teal-100 font-bold text-teal-900">{u.full_name.slice(0,1).toUpperCase()}</span>
          <div className="min-w-0"><p className="break-words font-semibold">{u.full_name}{account.user_id === u.id && " (vos)"}</p>
            <p className="break-all text-xs text-slate-600">{u.email}</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs md:contents md:text-sm">
          <span>{roles[u.role]}</span>
          <span className={"w-fit rounded-full px-2.5 py-1 text-xs font-semibold " + badge[1]}>{badge[0]}</span>
        </div>
        <div className="flex justify-end gap-2">
          {invited && (
            <button type="button" className="secondary px-2.5 text-xs" disabled={resendingId === u.id}
              onClick={() => resendInvite(u)} title="Reenviar invitación por correo">
              <Mail size={14}/>{resendingId === u.id ? "Enviando…" : "Reenviar"}
            </button>
          )}
          <button type="button" className="secondary px-2" aria-label={"Editar " + u.full_name} title="Editar usuario" onClick={() => setDialog({user:u})}><Pencil size={16}/></button>
          {account.user_id !== u.id && !invited && <button type="button" className={"secondary px-2 " + (u.is_active ? "text-red-700" : "text-teal-700")}
            aria-label={(u.is_active ? "Desactivar " : "Activar ") + u.full_name} title={u.is_active ? "Desactivar" : "Activar"}
            onClick={() => setDialog({user:u,toggle:true})}><Power size={16}/></button>}
        </div>
      </li>
    })}</ul>
    {dialog && <UserDialog {...dialog} account={account} close={() => setDialog(null)} onSaved={saved}/>}
  </section>
}
