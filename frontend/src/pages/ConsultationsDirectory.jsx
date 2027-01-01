import { watchVisible } from "../watchVisible"
import React, { useCallback, useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import LoadingState from "../components/LoadingState"
import { authenticatedRequest as api } from "../useSession"
import { localDay } from "../data/mockData"
import { normalizeAppointment } from "../data/appointments"
import ConsultationsPage from "./ConsultationsPage"

export default function ConsultationsDirectory({ account }) {
  const navigate = useNavigate()
  const sequence = useRef(0)
  const [today, setToday] = useState(localDay)
  const [resources, setResources] = useState(null)
  const [appointments, setAppointments] = useState([])
  const [encounters, setEncounters] = useState([])
  const [resourceError, setResourceError] = useState("")
  const [loadingQueue, setLoadingQueue] = useState(true)
  const [error, setError] = useState("")
  const [stale, setStale] = useState(false)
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

  const fetchQueue = useCallback(async () => {
    const day = localDay()
    const apptParams = new URLSearchParams({ date: day })
    const encParams = new URLSearchParams({ kind: "consultation", queue_day: day })
    if (mine && account.veterinarian_id) {
      apptParams.set("veterinarian_id", account.veterinarian_id)
      encParams.set("veterinarian_id", account.veterinarian_id)
    }
    const [appts, encs] = await Promise.all([
      api("appointments?" + apptParams.toString()),
      api("encounters?" + encParams.toString()),
    ])
    return {
      day,
      appointments: appts.map(normalizeAppointment),
      encounters: encs.filter(e => e.status === "open" || e.day === day),
    }
  }, [mine, account.veterinarian_id])

  const loadQueue = useCallback(async (showPending = false) => {
    const id = ++sequence.current
    if (showPending) setLoadingQueue(true)
    try {
      const result = await fetchQueue()
      if (id !== sequence.current) return
      setToday(result.day)
      setAppointments(result.appointments)
      setEncounters(result.encounters)
      setError("")
      setStale(false)
    } catch (err) {
      if (id === sequence.current) setError(err.message)
    } finally {
      if (id === sequence.current) setLoadingQueue(false)
    }
  }, [fetchQueue])

  useEffect(() => {
    setLoadingQueue(true)
    return watchVisible(async () => {
      const id = sequence.current
      const result = await fetchQueue()
      return () => {
        if (id !== sequence.current) return
        setToday(result.day)
        setAppointments(result.appointments)
        setEncounters(result.encounters)
        setError("")
        setStale(false)
        setLoadingQueue(false)
      }
    }, (err, first) => {
      if (first) {
        setError(err.message)
        setLoadingQueue(false)
      } else {
        setStale(true)
      }
    })
  }, [retry, fetchQueue])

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
    <>
      {stale && <p role="status" className="mb-2 text-sm text-amber-800">Sin sincronizar. Reintentando…</p>}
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
    </>
  )
}
