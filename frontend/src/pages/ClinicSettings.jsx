import React, { useEffect, useRef, useState } from "react"
import { useOutletContext, useSearchParams } from "react-router-dom"
import { settingsView } from "../components/layout/SectionNav"
import { siteLink } from "../domains"
import UserDirectory, { InviteNotice } from "../components/UserDirectory"
import { Building2, Check, Mail, Plus, Stethoscope, X } from "lucide-react"
import { authenticatedRequest as api } from "../useSession"

export function ClinicForm({ clinic, save, readOnly = false }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState("")
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    () => clinic.email_notifications_enabled !== false
  )

  useEffect(() => {
    setNotificationsEnabled(clinic.email_notifications_enabled !== false)
  }, [clinic.email_notifications_enabled])

  async function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    data.email_notifications_enabled = notificationsEnabled
    setBusy(true)
    try {
      await save(data)
      setResult("Cambios guardados")
    } catch (err) {
      setResult(err.message)
    } finally {
      setBusy(false)
    }
  }
  return <form onSubmit={submit} onChange={() => setResult("")} className="grid gap-4 border-t pt-5 text-sm">
    <h2 className="flex items-center gap-2 font-semibold"><Building2 className="text-teal-700" size={18}/>Datos de la clínica</h2>
    <div className="grid gap-4 lg:grid-cols-2">
    <label className="lg:col-span-2">Nombre<input className="field" name="name" required maxLength={160} readOnly={readOnly} defaultValue={clinic.name}/></label>
    <label>Dirección<input className="field" name="address" required maxLength={255} readOnly={readOnly} defaultValue={clinic.address}/></label>
    <label>Teléfono<input className="field" name="phone" type="tel" required maxLength={40} readOnly={readOnly} defaultValue={clinic.phone}/></label>
    </div>
    <div className="grid gap-3 border-t pt-5">
      <h2 className="flex items-center gap-2 font-semibold"><Mail className="text-teal-700" size={18}/>Notificaciones por correo</h2>
      <label className={`flex items-start gap-3 ${readOnly ? "text-slate-600" : "cursor-pointer"}`}>
        <input
          type="checkbox"
          className="mt-0.5 size-4 shrink-0 rounded accent-teal-700"
          checked={notificationsEnabled}
          disabled={readOnly}
          onChange={e => { setNotificationsEnabled(e.target.checked); setResult("") }}
        />
        <span className="min-w-0">
          <span className="block font-medium text-slate-900">Enviar recordatorios automáticos de turnos por correo</span>
          <span className="mt-0.5 block text-xs text-slate-600">
            {!notificationsEnabled
              ? "Desactivado: no se programan ni envían recordatorios automáticos por correo a los clientes."
              : clinic.email_service_configured === false
                ? "Activado para la clínica, pero el servidor tiene el envío desactivado (EMAIL_PROVIDER=dummy)."
                : "Los turnos con correo de cliente válido reciben un recordatorio automático antes del horario."}
          </span>
        </span>
      </label>
    </div>
    {readOnly ? <p className="text-slate-600">Solo administración puede editar estos datos.</p> :
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <span role="status" className="text-xs text-slate-600">{result}</span>
        <button type="submit" className="primary" disabled={busy}><Check size={16}/>{busy ? "Guardando…" : "Guardar cambios"}</button>
      </div>}
  </form>
}

function ProfessionalDialog({ vet, close, saved }) {
  const ref = useRef(null)
  const [invite, setInvite] = useState(Boolean(vet))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])

  async function submit(event) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError("")
    try {
      const result = vet
        ? await api("veterinarians/" + vet.id + "/invite", data)
        : await api("veterinarians", { ...data, invite })
      saved(result)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return <dialog ref={ref} aria-labelledby="professional-title" onClose={close}
    onCancel={event => { if (busy) event.preventDefault() }}
    className="panel m-auto w-[min(94vw,500px)] backdrop:bg-slate-900/35">
    <form onSubmit={submit} className="grid gap-4 text-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 id="professional-title" className="text-lg font-semibold">{vet ? "Invitar a " + vet.full_name : "Nuevo profesional"}</h2>
        <button type="button" disabled={busy} aria-label="Cerrar" onClick={close}><X size={18}/></button>
      </div>
      {!vet && <>
        <label>Nombre y apellido<input className="field" name="full_name" required maxLength={160}/></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Matrícula<input className="field" name="license" required maxLength={64}/></label>
          <label>Jurisdicción<input className="field" name="jurisdiction" required maxLength={100}/></label>
        </div>
        <label>Especialidad (opcional)<input className="field" name="specialty" maxLength={120}/></label>
        <label className="flex items-center gap-2 border-t pt-4 font-medium">
          <input type="checkbox" className="size-4 accent-teal-700" checked={invite} onChange={e => setInvite(e.target.checked)}/>
          Invitar a usar VetLine
        </label>
      </>}
      <p className="text-slate-600">{vet ? "Al aceptar tendrá acceso como profesional y conservará sus horarios y turnos."
        : invite ? "Podés asignarle turnos mientras espera la invitación."
        : "Podés asignarle horarios y turnos sin crear una cuenta. Si necesita acceso, podés invitarlo después."}</p>
      {invite && <label>Correo electrónico<input className="field" name="email" type="email" required maxLength={254}/></label>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
        <button type="button" className="secondary" disabled={busy} onClick={close}>Cancelar</button>
        <button className="primary" disabled={busy}>{busy ? "Guardando…" : vet ? "Enviar invitación" : invite ? "Crear e invitar" : "Crear profesional"}</button>
      </div>
    </form>
  </dialog>
}

function VetSpecialtyRow({ vet, readOnly, onSaved, onInvite }) {
  const [specialty, setSpecialty] = useState(vet.specialty || "")
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("")
  const dirty = specialty.trim() !== (vet.specialty || "")

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setStatus("")
    try {
      const updated = await api("veterinarians/" + vet.id, { specialty: specialty.trim() }, "PATCH")
      onSaved(updated)
      setSpecialty(updated.specialty || "")
      setStatus("Guardado")
    } catch (err) {
      setStatus(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="grid gap-3 border-t pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <div>
        <p className="font-medium text-slate-900">{vet.full_name}</p>
        <p className="text-xs text-slate-600">{vet.license} · {vet.jurisdiction}</p>
        {!readOnly && <p className="mt-1 text-xs font-medium text-teal-800">
          {{ schedule: "Solo agenda", invited: "Invitación enviada · Gestionar en Usuarios", active: "Con acceso" }[vet.access]}
        </p>}
      </div>
      <div>
        <label htmlFor={"spec-" + vet.id} className="block text-xs font-medium text-slate-600">Especialidad</label>
        <input id={"spec-" + vet.id} className="field" maxLength={120} readOnly={readOnly}
          placeholder="Ej. Clínica médica, Cirugía, Diagnóstico"
          value={specialty} onChange={e => { setSpecialty(e.target.value); setStatus("") }}/>
      </div>
      {!readOnly && (
        <div className="flex items-center gap-2">
          {vet.access === "schedule" && <button type="button" className="secondary" onClick={onInvite}><Mail size={15}/>Invitar</button>}
          <button type="submit" disabled={!dirty || busy} className="secondary disabled:opacity-50">
            <Check size={15}/>{busy ? "Guardando…" : "Guardar"}
          </button>
          {status && <span role="status" className="text-xs text-teal-700">{status}</span>}
        </div>
      )}
    </form>
  )
}

export default function ClinicSettings({ clinic, save, updateProfile }) {
  const { toggle } = useOutletContext()
  const readOnly = clinic.role !== "admin"
  const [params] = useSearchParams()
  const section = settingsView(params, !readOnly)
  const [revision, setRevision] = useState(0)
  const [vets, setVets] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState(null)
  const [vetError, setVetError] = useState("")

  useEffect(() => {
    let active = true
    setVetError("")
    api("veterinarians").then(rows => {
      if (active) setVets(rows)
    }).catch(err => { if (active) setVetError(err.message) })
    return () => { active = false }
  }, [revision])

  return <div className="w-full shrink-0 space-y-5">
    <header className="flex items-center gap-3">{toggle}<h1 className="text-2xl font-semibold">Configuración</h1></header>
    {section === "usuarios" && !readOnly && <UserDirectory account={clinic} onUpdate={user => {
      if (user.role === "veterinarian") setRevision(n => n + 1)
      if (user.id === clinic.user_id) updateProfile(user)
    }}/>}
    <div hidden={section !== "clinica"}><ClinicForm clinic={clinic} save={save} readOnly={readOnly}/></div>
    <section className={section === "profesionales" ? "grid gap-4 border-t pt-5 text-sm" : "hidden"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
        <Stethoscope className="text-teal-700" size={18}/>Equipo profesional y especialidades
        </h2>
        {!readOnly && <button type="button" className="primary" onClick={() => setDialog({})}>
          <Plus size={16}/>Nuevo profesional
        </button>}
      </div>
      {dialog && <ProfessionalDialog vet={dialog.vet} close={() => setDialog(null)} saved={result => {
        setDialog(null)
        setRevision(n => n + 1)
        setNotice(result.invitation_token ? {
          name: result.full_name, email: result.email, emailed: result.email_queued,
          link: new URL(siteLink("panel", "/activar"), location.origin).href + "#" + result.invitation_token,
        } : null)
      }}/>}
      {notice && <InviteNotice invite={notice} onDismiss={() => setNotice(null)}/>}
      <p className="text-xs text-slate-600">
        La especialidad se muestra debajo del nombre de cada veterinario en Agenda, Horarios y Quirófano.
      </p>
      {vetError && <p role="alert" className="text-red-700">{vetError}</p>}
      {!vets && !vetError && <p role="status">Cargando profesionales…</p>}
      {vets?.length === 0 && <p className="text-slate-600">No hay profesionales activos registrados.</p>}
      {vets?.map(v => (
        <VetSpecialtyRow key={v.id} vet={v} onInvite={() => setDialog({ vet: v })} readOnly={readOnly} onSaved={updated =>
          setVets(list => list.map(item => item.id === updated.id ? updated : item))
        }/>
      ))}
    </section>
  </div>
}
