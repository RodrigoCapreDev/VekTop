import { watchVisible } from "../watchVisible"
import LoadingState from "../components/LoadingState"
import React, { useEffect, useState } from "react"
import { authenticatedRequest as api } from "../useSession"
import { localDay, shift } from "../data/mockData"
import SurgeryPage from "./SurgeryPage"

export default function SurgeryDirectory({ account }) {
  const [day, setDay] = useState(localDay)
  const [week, setWeek] = useState(false)
  const [loadedRange, setLoadedRange] = useState(null)
  const [resources, setResources] = useState(null)
  const [surgeries, setSurgeries] = useState([])
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [stale, setStale] = useState(false)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([
      api("surgery-types"),
      api("patients"),
      api("veterinarians"),
      api("rooms"),
      api("shifts"),
      api("items"),
    ])
      .then(([surgeryTypes, patients, vets, rooms, shifts, items]) => {
        if (!active) return
        setResources({
          surgeryTypes,
          patients: patients.map(row => ({
            id: row.id,
            pet: row.name,
            owner: row.owner.full_name,
            species: row.species,
            record: row.record_number,
          })),
          vets,
          rooms: rooms.filter(r => r.kind === "surgery"),
          shifts: shifts.filter(s => s.room_kind === "surgery"),
          items,
        })
      })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    const params = new URLSearchParams({ date_from: day, date_to: week ? shift(day, 6) : day })
    return watchVisible(async () => {
      const rows = await api("surgeries?" + params)
      return () => {
        setSurgeries(rows)
        setLoadedRange({ day, week })
        setStale(false)
      }
    }, (err, first) => first ? setError(err.message) : setStale(true))
  }, [day, week, refresh])

  async function reloadSurgery(id) {
    const fresh = await api("surgeries/" + id)
    setSurgeries(list => list.map(s => s.id === fresh.id ? fresh : s))
    return fresh
  }

  async function createSurgery(body) {
    const created = await api("surgeries", body)
    setRefresh(n => n + 1)
    return created
  }

  async function updateSurgery(id, patch) {
    const updated = await api("surgeries/" + id, patch, "PATCH")
    setSurgeries(list => list.map(s => s.id === updated.id ? updated : s))
    return updated
  }

  async function addPreOp(surgeryId, body) {
    await api("surgeries/" + surgeryId + "/preops", body)
    return reloadSurgery(surgeryId)
  }

  async function createEstimate(surgeryId, body) {
    await api("surgeries/" + surgeryId + "/estimates", body)
    return reloadSurgery(surgeryId)
  }

  async function updateEstimate(surgeryId, estimateId, status) {
    await api(`surgeries/${surgeryId}/estimates/${estimateId}`, { status }, "PATCH")
    return reloadSurgery(surgeryId)
  }

  async function addDeposit(surgeryId, body) {
    await api("surgeries/" + surgeryId + "/deposits", body)
    return reloadSurgery(surgeryId)
  }

  async function signReport(surgeryId, body) {
    await api("surgeries/" + surgeryId + "/reports", body)
    return reloadSurgery(surgeryId)
  }

  async function createSurgeryType(body) {
    const created = await api("surgery-types", body)
    setResources(current => current ? {
      ...current,
      surgeryTypes: [...current.surgeryTypes, created].sort((a, b) => a.name.localeCompare(b.name, "es")),
    } : current)
    return created
  }

  async function archiveSurgeryType(typeId) {
    await api("surgery-types/" + typeId, undefined, "DELETE")
    setResources(current => current ? {
      ...current,
      surgeryTypes: current.surgeryTypes.filter(t => t.id !== typeId),
    } : current)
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
  if (!resources || !loadedRange) return <LoadingState layout="calendar">Cargando turnos de quirófano…</LoadingState>

  return (
    <>
      {stale && <p role="status" className="mb-2 text-sm text-amber-800">Sin sincronizar. Reintentando…</p>}
    <SurgeryPage
      pending={loadedRange.day !== day || loadedRange.week !== week}
      account={account}
      {...resources}
      surgeries={surgeries}
      day={day}
      setDay={setDay}
      week={week}
      setWeek={setWeek}
      createSurgery={createSurgery}
      updateSurgery={updateSurgery}
      addPreOp={addPreOp}
      createEstimate={createEstimate}
      updateEstimate={updateEstimate}
      addDeposit={addDeposit}
      signReport={signReport}
      createSurgeryType={createSurgeryType}
      archiveSurgeryType={archiveSurgeryType}
    />
    </>
  )
}
