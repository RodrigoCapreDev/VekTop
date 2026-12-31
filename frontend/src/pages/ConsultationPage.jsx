import React, { useEffect, useState } from "react"
import { Link, useLocation, useNavigate, useOutletContext, useParams } from "react-router-dom"
import { ArrowLeft, ArrowUpRight, PawPrint, TriangleAlert } from "lucide-react"
import { authenticatedRequest as api } from "../useSession"
import { normalizeAppointment } from "../data/appointments"
import LoadingState from "../components/LoadingState"
import EvolutionForm from "../components/clinical/EvolutionForm"

async function loadConsultation(patientId, encounterId) {
  if (encounterId === "nueva") {
    const [patient, vets, rooms, appointments, encounters, catalogItems] = await Promise.all([
      api("patients/" + patientId), api("veterinarians"), api("rooms"),
      api("appointments?pet_id=" + patientId), api("encounters?pet_id=" + patientId),
      api("items"),
    ])
    const used = new Set(encounters.map(e => e.appointment_id))
    const openAppointments = appointments.map(normalizeAppointment).filter(a =>
      a.status !== "cancelled" && !a.surgeryId && a.roomKind !== "surgery" && !used.has(a.id))
    return { patient, vets, rooms, openAppointments, encounter: null, catalogItems }
  }
  const [patient, encounter, catalogItems] = await Promise.all([
    api("patients/" + patientId), api("encounters/" + encounterId), api("items"),
  ])
  if (encounter.pet_id !== patient.id || encounter.kind !== "consultation") {
    throw new Error("La consulta no corresponde a este paciente.")
  }
  if (encounter.status !== "open" && !encounter.latest_note?.signed_at) {
    throw new Error("Esta consulta ya está cerrada.")
  }
  return { patient, encounter, vets: [], rooms: [], openAppointments: [], catalogItems }
}

export default function ConsultationPage({ account }) {
  const { patientId, encounterId } = useParams()
  return <Consultation key={patientId + "/" + encounterId} {...{ patientId, encounterId, account }}/>
}

function Consultation({ patientId, encounterId, account }) {
  const { toggle } = useOutletContext()
  const { state } = useLocation()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [saved, setSaved] = useState(Boolean(state?.saved))
  const [dirty, setDirty] = useState(false)
  const profile = "/pacientes/" + patientId
  const back = state?.fromProfile ? profile : "/consultas"

  useEffect(() => {
    if (!dirty) return
    function preventUnload(event) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener("beforeunload", preventUnload)
    return () => window.removeEventListener("beforeunload", preventUnload)
  }, [dirty])

  function leave(destination) {
    if (!dirty || window.confirm("Hay cambios sin guardar. ¿Querés salir y descartarlos?")) {
      navigate(destination, { replace: true })
    }
  }

  useEffect(() => {
    let active = true
    loadConsultation(patientId, encounterId).then(result => {
      if (active) setData(result)
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [patientId, encounterId, retry])

  function onSaved(result, signed) {
    setDirty(false)
    if (signed) {
      navigate(back, { replace: true })
    } else if (!data.encounter) {
      navigate(`/consultas/${patientId}/${result.id}`, { replace: true, state: { ...state, saved: true } })
    } else {
      setData(current => ({ ...current, encounter: result }))
      setSaved(true)
    }
  }

  if (error) return <div className="flex flex-wrap items-center gap-3 text-sm">
    <p role="alert" className="text-red-700">{error}</p>
    <button type="button" className="secondary" onClick={() => { setError(""); setRetry(n => n + 1) }}>Reintentar</button>
    <Link to={back} className="secondary">Volver</Link>
  </div>
  if (!data) return <LoadingState layout="detail">Cargando consulta…</LoadingState>
  const { patient, encounter } = data
  const mode = !encounter ? "new" : encounter.latest_note?.signed_at ? "amend" : "continue"

  return <div className="w-full shrink-0">
    <header className="flex flex-wrap items-center gap-3">
      {toggle}
      <button type="button" onClick={() => leave(back)} className="inline-flex items-center gap-2 text-sm font-medium text-teal-800 hover:underline">
        <ArrowLeft size={16}/>{state?.fromProfile ? "Volver a la ficha" : "Volver a Consultas"}
      </button>
      {encounter && <span className="ml-auto text-sm text-slate-600">{encounter.veterinarian_name} · {encounter.room_name}</span>}
    </header>
    <section aria-label="Datos del paciente" className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b py-3 text-sm">
        <div className="flex min-w-0 items-center gap-3">
          <PawPrint size={42} className="shrink-0 rounded-xl bg-teal-50 p-2.5 text-teal-700"/>
          <div className="min-w-0">
            <p className="break-words text-lg font-semibold">{patient.name}</p>
            <p className="break-words text-slate-600">{[patient.species, patient.breed, patient.record_number].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="min-w-0 sm:border-l sm:pl-4">
          <p className="text-xs text-slate-600">Tutor</p>
          <p className="break-words font-medium">{patient.owner.full_name}</p>
        </div>
        <button type="button" onClick={() => leave(profile)} className="inline-flex items-center gap-1 font-medium text-teal-800 hover:underline sm:ml-auto">
          Ver historia clínica <ArrowUpRight size={15}/>
        </button>
        {patient.alert && <p className="flex w-full items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
          <TriangleAlert size={16} className="mt-0.5 shrink-0"/><span className="min-w-0 break-words">{patient.alert}</span>
        </p>}
    </section>
    <EvolutionForm {...data} mode={mode} account={account} saved={saved} onEdit={() => { setSaved(false); setDirty(true) }}
      onSaved={onSaved} close={() => leave(back)}/>
  </div>
}
