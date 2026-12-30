import React, { useEffect, useState } from "react"
import { useOutletContext, useSearchParams } from "react-router-dom"
import UserDirectory from "../components/UserDirectory"
import { AccountSettings } from "../components/AccountSettings"
import { Building2, Check, Stethoscope } from "lucide-react"
import { authenticatedRequest as api } from "../useSession"

export function ClinicForm({ clinic, save, readOnly = false }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState("")
  async function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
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
  return <form onSubmit={submit} onChange={() => setResult("")} className="grid gap-4 rounded-2xl border bg-white p-6 text-sm shadow-sm">
    <h2 className="flex items-center gap-2 font-semibold"><Building2 className="text-teal-700" size={18}/>Datos de la clínica</h2>
    <div className="grid gap-4 lg:grid-cols-2">
    <label className="lg:col-span-2">Nombre<input className="field" name="name" required maxLength={160} readOnly={readOnly} defaultValue={clinic.name}/></label>
    <label>Dirección<input className="field" name="address" required maxLength={255} readOnly={readOnly} defaultValue={clinic.address}/></label>
    <label>Teléfono<input className="field" name="phone" type="tel" required maxLength={40} readOnly={readOnly} defaultValue={clinic.phone}/></label>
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
  const [params, setParams] = useSearchParams()
  const sections = { cuenta: "Mi cuenta", clinica: "Clínica", profesionales: "Profesionales" }
  if (!readOnly) sections.usuarios = "Usuarios"
  const section = Object.hasOwn(sections, params.get("seccion")) ? params.get("seccion") : "cuenta"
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

  return <div className="mx-auto w-full max-w-[1440px] space-y-5">
    <header className="flex items-center gap-3">{toggle}<h1 className="text-2xl font-semibold">Configuración</h1></header>
    <nav aria-label="Secciones de configuración" className={"grid gap-1 rounded-xl border bg-white p-1.5 shadow-sm " + (readOnly ? "sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-4")}>
      {Object.entries(sections).map(([key, title]) =>
        <button key={key} type="button" aria-current={section === key ? "page" : undefined}
          onClick={() => setParams({ seccion: key })}
          className="flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-600 aria-[current=page]:bg-teal-800 aria-[current=page]:text-white aria-[current=page]:shadow-sm">{title}</button>
      )}
    </nav>
    {section === "cuenta" && <AccountSettings account={clinic}/>}
    {section === "usuarios" && !readOnly && <UserDirectory account={clinic} onUpdate={user => {
      if (user.role === "veterinarian") setRevision(n => n + 1)
      if (user.id === clinic.user_id) updateProfile(user)
    }}/>}
    <div hidden={section !== "clinica"}><ClinicForm clinic={clinic} save={save} readOnly={readOnly}/></div>
    <section className={section === "profesionales" ? "grid gap-4 rounded-2xl border bg-white p-6 text-sm shadow-sm" : "hidden"}>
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
