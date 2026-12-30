import React, { useEffect, useRef, useState } from "react"
import { Pencil, Power, UserPlus, Users, X } from "lucide-react"
import { authenticatedRequest as api } from "../useSession"
import LoadingState from "./LoadingState"

export const roles = { admin: "Administración", receptionist: "Recepción", veterinarian: "Profesional" }

function UserDialog({ account, user, toggle, close, onSaved }) {
  const dialog = useRef(null)
  const [role, setRole] = useState(user.role || "receptionist")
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
      if (values.password !== values.confirm) {
        setError("Las contraseñas no coinciden.")
        return
      }
      delete values.confirm
    }
    setError("")
    setBusy(true)
    try {
      const updated = creating ? await api("clinic/users", values) : await api("clinic/users/" + user.id, values, "PATCH")
      onSaved(updated, creating ? "Usuario creado" : toggle ? (updated.is_active ? "Usuario activado" : "Usuario desactivado") : "Cambios guardados")
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return <dialog ref={dialog} aria-labelledby="user-title" className="m-auto max-h-[90dvh] w-[min(34rem,94vw)] overflow-auto p-5 text-sm text-slate-900"
    onCancel={e => { if (busy) e.preventDefault() }} onClose={close}>
    <header className="mb-5 flex items-center justify-between gap-3">
      <h2 id="user-title" className="text-xl font-semibold">{toggle ? action + " usuario" : creating ? "Nuevo usuario" : "Editar usuario"}</h2>
      <button type="button" aria-label="Cerrar" disabled={busy} onClick={close}><X size={17}/></button>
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
          {role === "veterinarian" && (creating ? <div className="grid gap-3 rounded-lg bg-teal-50 p-3 sm:grid-cols-2">
            <label>Matrícula<input required name="license" maxLength={64} className="field"/></label>
            <label>Jurisdicción<input required name="jurisdiction" maxLength={100} className="field"/></label>
            <label className="sm:col-span-2">Especialidad (opcional)<input name="specialty" maxLength={120} className="field"/></label>
          </div> : <p className="text-xs text-slate-600">El rol está vinculado a la matrícula. Podés editar la especialidad en Profesionales.</p>)}
          {creating && <>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>Contraseña<input required type="password" name="password" autoComplete="new-password" minLength={12} maxLength={256} className="field"/></label>
              <label>Repetir contraseña<input required type="password" name="confirm" autoComplete="new-password" className="field"/></label>
            </div>
            <p className="text-xs text-slate-600">Usá al menos 12 caracteres. La cuenta quedará activa y no se enviará un correo automático.</p>
          </>}
        </fieldset>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
      <footer className="mt-5 flex flex-wrap justify-end gap-2 border-t pt-4">
        <button type="button" className="secondary" disabled={busy} onClick={close}>Cancelar</button>
        <button type="submit" disabled={busy} className={toggle && user.is_active ? "primary bg-red-700 hover:bg-red-800" : "primary"}>
          {busy ? "Guardando…" : toggle ? action : creating ? "Crear usuario" : "Guardar cambios"}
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
  useEffect(() => {
    let active = true
    api("clinic/users").then(rows => { if (active) setUsers(rows) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [])
  function saved(user, message) {
    setUsers(prev => [...prev.filter(u => u.id !== user.id), user].sort((a,b) => a.full_name.localeCompare(b.full_name, "es")))
    if (!dialog.user.id) {
      setQuery("")
      setRole("")
      setStatus("")
    }
    setResult(message + " · " + user.full_name)
    setDialog(null)
    onUpdate(user)
  }
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>
  if (!users) return <LoadingState layout="list">Cargando usuarios…</LoadingState>
  const visible = users.filter(u => (!role || role === u.role) &&
    (!status || status === String(u.is_active)) &&
    (u.full_name + " " + u.email).toLowerCase().includes(query.trim().toLowerCase()))
  return <section className="rounded-2xl border bg-white p-4 text-sm shadow-sm sm:p-6">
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
        <option value="">Estados</option><option value="true">Activos</option><option value="false">Inactivos</option>
      </select>
    </div>
    {result && <p role="status" className="mb-3 break-words rounded-lg bg-teal-50 p-3 text-teal-900">{result}</p>}
    <p className="mb-2 text-xs text-slate-600">{visible.length ? visible.length + " de " + users.length + " usuarios" : "Sin coincidencias"}</p>
    <ul>{visible.map(u => <li key={u.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-t py-3 md:grid-cols-[minmax(0,1fr)_9rem_6rem_5.5rem] md:gap-3">
      <div className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-1">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-teal-100 font-bold text-teal-900">{u.full_name.slice(0,1).toUpperCase()}</span>
        <div className="min-w-0"><p className="break-words font-semibold">{u.full_name}{account.user_id === u.id && " (vos)"}</p>
          <p className="break-all text-xs text-slate-600">{u.email}</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs md:contents md:text-sm">
      <span>{roles[u.role]}</span>
      <span className={"w-fit rounded-full px-2.5 py-1 text-xs font-semibold " + (u.is_active ? "bg-emerald-100 text-emerald-900" : "bg-slate-200 text-slate-700")}>{u.is_active ? "Activo" : "Inactivo"}</span>
      </div>
      <div className="flex gap-2">
        <button type="button" className="secondary px-2" aria-label={"Editar " + u.full_name} title="Editar usuario" onClick={() => setDialog({user:u})}><Pencil size={16}/></button>
        {account.user_id !== u.id && <button type="button" className={"secondary px-2 " + (u.is_active ? "text-red-700" : "text-teal-700")}
          aria-label={(u.is_active ? "Desactivar " : "Activar ") + u.full_name} title={u.is_active ? "Desactivar" : "Activar"}
          onClick={() => setDialog({user:u,toggle:true})}><Power size={16}/></button>}
      </div>
    </li>)}</ul>
    {dialog && <UserDialog {...dialog} account={account} close={() => setDialog(null)} onSaved={saved}/>}
  </section>
}
