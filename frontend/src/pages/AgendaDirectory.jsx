import LoadingState from "../components/LoadingState"
import React, { useEffect, useState } from "react"
import { authenticatedRequest as api } from "../useSession"
import { localDay, shift } from "../data/mockData"
import { normalizeAppointment } from "../data/appointments"
import AgendaPage from "./AgendaPage"
import { readAgendaPreferences } from "../data/agendaPreferences"

export default function AgendaDirectory({ account }) {
  const [day, setDay] = useState(localDay)
  const [defaults] = useState(() => readAgendaPreferences(account.user_id))
  const [week, setWeek] = useState(defaults.week)
  const [loadedRange, setLoadedRange] = useState(null)
  const [resources, setResources] = useState(null)
  const [items, setItems] = useState([])
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([api("veterinarians"), api("shifts"), api("patients")]).then(([vets, shifts, rows]) => {
      if (!active) return
      const patients = rows.map(row => ({
        id: row.id,
        pet: row.name,
        phone: row.owner.phone,
        record: row.record_number,
        owner: row.owner.full_name,
        species: row.species,
      }))
      setResources({ vets, shifts, patients })
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    if (!resources) return
    let active = true
    const endDay = week ? shift(day, 6) : day
    const params = new URLSearchParams({ date_from: day, date_to: endDay })
    if (account.role === "veterinarian" && account.veterinarian_id) {
      params.set("veterinarian_id", account.veterinarian_id)
    }
    api("appointments?" + params.toString()).then(rows => {
      if (!active) return
      setItems(rows.map(normalizeAppointment))
      setLoadedRange({ day, week })
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [resources, day, week, refresh, account.role, account.veterinarian_id])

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
          { id: saved.patientId, pet: saved.pet, phone: create.quick_pet.owner.phone, owner: saved.owner, species: saved.species },
        ].sort((a, b) => a.pet.localeCompare(b.pet, "es")),
      } : current)
    }
    setRefresh(n => n + 1)
    return saved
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
      patients={resources.patients}
      items={items}
      day={day}
      setDay={setDay}
      week={week}
      setWeek={setWeek}
      save={saveAppointment}
    />
  )
}
