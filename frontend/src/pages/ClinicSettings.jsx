import React, { useEffect, useState } from "react"
import { useOutletContext, useSearchParams } from "react-router-dom"
import { settingsView } from "../components/layout/SectionNav"
import UserDirectory from "../components/UserDirectory"
import { Building2, Check, Mail, Stethoscope } from "lucide-react"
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

function VetSpecialtyRow({ vet, readOnly, onSaved }) {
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
      </div>
      <div>
        <label htmlFor={"spec-" + vet.id} className="block text-xs font-medium text-slate-600">Especialidad</label>
        <input id={"spec-" + vet.id} className="field" maxLength={120} readOnly={readOnly}
          placeholder="Ej. Clínica médica, Cirugía, Diagnóstico"
          value={specialty} onChange={e => { setSpecialty(e.target.value); setStatus("") }}/>
      </div>
      {!readOnly && (
        <div className="flex items-center gap-2">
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
      <h2 className="flex items-center gap-2 font-semibold">
        <Stethoscope className="text-teal-700" size={18}/>Equipo profesional y especialidades
      </h2>
      <p className="text-xs text-slate-600">
        La especialidad se muestra debajo del nombre de cada veterinario en Agenda, Horarios y Quirófano.
      </p>
      {vetError && <p role="alert" className="text-red-700">{vetError}</p>}
      {!vets && !vetError && <p role="status">Cargando profesionales…</p>}
      {vets?.length === 0 && <p className="text-slate-600">No hay profesionales activos registrados.</p>}
      {vets?.map(v => (
        <VetSpecialtyRow key={v.id} vet={v} readOnly={readOnly} onSaved={updated =>
          setVets(list => list.map(item => item.id === updated.id ? updated : item))
        }/>
      ))}
    </section>
  </div>
}
