import React, { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import LoadingState from "../components/LoadingState"
import { authenticatedRequest as api } from "../useSession"
import { localDay } from "../data/mockData"
import { normalizeAppointment } from "../data/appointments"
import ConsultationsPage from "./ConsultationsPage"

export default function ConsultationsDirectory({ account }) {
  const navigate = useNavigate()
  const [today] = useState(localDay)
  const [resources, setResources] = useState(null)
  const [appointments, setAppointments] = useState([])
  const [encounters, setEncounters] = useState([])
  const [resourceError, setResourceError] = useState("")
  const [loadingQueue, setLoadingQueue] = useState(true)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  const mine = account.role === "veterinarian"

  useEffect(() => {
    let active = true
    Promise.all([
      api("veterinarians"),
      api("shifts"),
      api("rooms"),
      api("patients"),
    ])
      .then(([vets, shifts, rooms, rows]) => {
        if (!active) return
        const patients = rows.map(row => ({
          id: row.id,
          pet: row.name,
          phone: row.owner.phone,
          record: row.record_number,
          owner: row.owner.full_name,
          species: row.species,
        }))
        setResources({ vets, shifts, rooms, patients })
      })
      .catch(err => {
        if (active) setResourceError(err.message)
      })
    return () => { active = false }
  }, [retry])

  const loadQueue = useCallback(async (showPending = false) => {
    if (showPending) setLoadingQueue(true)
    try {
      const apptParams = new URLSearchParams({ date: today })
      const encParams = new URLSearchParams({ kind: "consultation", queue_day: today })
      if (mine && account.veterinarian_id) {
        apptParams.set("veterinarian_id", account.veterinarian_id)
        encParams.set("veterinarian_id", account.veterinarian_id)
      }
      const [appts, encs] = await Promise.all([
        api("appointments?" + apptParams.toString()),
        api("encounters?" + encParams.toString()),
      ])
      setAppointments(appts.map(normalizeAppointment))
      setEncounters(encs.filter(e => e.status === "open" || e.day === today))
      setError("")
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingQueue(false)
    }
  }, [today, mine, account.veterinarian_id])

  useEffect(() => {
    loadQueue(true)
    const poll = setInterval(() => { if (!document.hidden) loadQueue(false) }, 15000)
    return () => clearInterval(poll)
  }, [retry, loadQueue])

  async function saveAppointment({ id, create, patch }) {
    const row = id
      ? await api("appointments/" + id, patch, "PATCH")
      : await api("appointments", create)
    const saved = normalizeAppointment(row)
    if (create?.quick_pet) {
      setResources(current => current ? {
        ...current,
        patients: [
          ...current.patients.filter(p => p.id !== saved.patientId),
          {
            id: saved.patientId,
            pet: saved.pet,
            phone: create.quick_pet.owner.phone,
            owner: saved.owner,
            species: saved.species,
            record: saved.record,
          },
        ].sort((a, b) => a.pet.localeCompare(b.pet, "es")),
      } : current)
    }
    await loadQueue(false)
    return saved
  }

  async function markWaiting(appt) {
    await api("appointments/" + appt.id, { status: "waiting" }, "PATCH")
    await loadQueue(false)
  }

  async function startConsultation(appt) {
    if (appt.encounterId) {
      navigate(`/consultas/${appt.patientId}/${appt.encounterId}`)
      return
    }
    const created = await api("encounters", {
      appointment_id: appt.id,
      kind: "consultation",
    })
    navigate(`/consultas/${appt.patientId}/${created.id}`)
  }

  if (resourceError && !resources) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
        <span>{resourceError}</span>
        <button type="button" className="secondary" onClick={() => {
          setResourceError("")
          setRetry(n => n + 1)
        }}>Reintentar</button>
      </div>
    )
  }
  if (!resources) return <LoadingState layout="list">Cargando consultas…</LoadingState>

  return (
    <ConsultationsPage
      account={account}
      today={today}
      vets={resources.vets}
      shifts={resources.shifts}
      rooms={resources.rooms}
      patients={resources.patients}
      appointments={appointments}
      encounters={encounters}
      loading={loadingQueue}
      error={error}
      onRefresh={() => loadQueue(true)}
      onMarkWaiting={markWaiting}
      onStartConsultation={startConsultation}
      onSaveAppointment={saveAppointment}
    />
  )
}
