import LoadingState from "../components/LoadingState"
import React, { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { authenticatedRequest as api } from "../useSession"
import { localDay, shift } from "../data/mockData"
import { normalizeAppointment } from "../data/appointments"
import AgendaPage from "./AgendaPage"
import { readAgendaPreferences } from "../data/agendaPreferences"

export default function AgendaDirectory({ account }) {
  const navigate = useNavigate()
  const [day, setDay] = useState(localDay)
  const [defaults] = useState(() => readAgendaPreferences(account.user_id))
  const [week, setWeek] = useState(defaults.week)
  const [loadedRange, setLoadedRange] = useState(null)
  const [resources, setResources] = useState(null)
  const [items, setItems] = useState([])
  const [waitingToday, setWaitingToday] = useState([])
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [refresh, setRefresh] = useState(0)

  const mine = account.role === "veterinarian"
  const canStart = account.role === "admin" || account.role === "veterinarian"

  useEffect(() => {
    let active = true
    Promise.all([
      api("veterinarians"),
      api("shifts"),
      api("rooms"),
      api("patients"),
    ]).then(([vets, shifts, rooms, rows]) => {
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
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    if (!resources) return
    let active = true
    const endDay = week ? shift(day, 6) : day
    const params = new URLSearchParams({ date_from: day, date_to: endDay })
    if (mine && account.veterinarian_id) {
      params.set("veterinarian_id", account.veterinarian_id)
    }
    api("appointments?" + params.toString()).then(rows => {
      if (!active) return
      setItems(rows.map(normalizeAppointment))
      setLoadedRange({ day, week })
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [resources, day, week, refresh, mine, account.veterinarian_id])

  // Cola en vivo de hoy para la barra rápida dentro de Mis turnos
  useEffect(() => {
    if (!resources || !mine || !account.veterinarian_id) return undefined
    let active = true
    function loadWaiting() {
      const params = new URLSearchParams({
        date: localDay(),
        status: "waiting",
        veterinarian_id: account.veterinarian_id,
      })
      api("appointments?" + params.toString())
        .then(rows => {
          if (active) setWaitingToday(rows.map(normalizeAppointment))
        })
        .catch(() => {})
    }
    loadWaiting()
    const poll = setInterval(loadWaiting, 15000)
    return () => {
      active = false
      clearInterval(poll)
    }
  }, [resources, mine, account.veterinarian_id, refresh])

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
    setRefresh(n => n + 1)
    return saved
  }

  async function startConsultation(appt) {
    if (appt.encounterId) {
      navigate(`/pacientes/${appt.patientId}?consulta=${appt.encounterId}`)
      return
    }
    const created = await api("encounters", {
      appointment_id: appt.id,
      kind: "consultation",
    })
    navigate(`/pacientes/${appt.patientId}?consulta=${created.id}`)
  }

  if (error) return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
      <span>{error}</span>
      <button type="button" className="secondary" onClick={() => {
        setError("")
        setRetry(n => n + 1)
        setRefresh(n => n + 1)
      }}>Reintentar</button>
    </div>
  )
  if (!resources || !loadedRange) return <LoadingState layout="calendar">Cargando agenda…</LoadingState>

  return (
    <AgendaPage
      initialList={defaults.list}
      pending={loadedRange.day !== day || loadedRange.week !== week}
      account={account}
      vets={resources.vets}
      shifts={resources.shifts}
      rooms={resources.rooms}
      patients={resources.patients}
      items={items}
      waitingToday={waitingToday}
      day={day}
      setDay={setDay}
      week={week}
      setWeek={setWeek}
      save={saveAppointment}
      onStartConsultation={canStart ? startConsultation : null}
    />
  )
}
