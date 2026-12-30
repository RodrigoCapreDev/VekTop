import React, { useEffect, useState } from "react"
import { authenticatedRequest as api } from "../useSession"
import SurgeryPage from "./SurgeryPage"

export default function SurgeryDirectory({ account }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  async function loadAll() {
    const [surgeries, surgeryTypes, patients, vets, rooms, shifts] = await Promise.all([
      api("surgeries"),
      api("surgery-types"),
      api("patients"),
      api("veterinarians"),
      api("rooms"),
      api("shifts"),
    ])
    return {
      surgeries,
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
      shifts,
    }
  }

  useEffect(() => {
    let active = true
    loadAll()
      .then(result => { if (active) setData(result) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [retry])

  async function refreshSurgeries() {
    const surgeries = await api("surgeries")
    setData(current => current ? { ...current, surgeries } : current)
  }

  async function createSurgery(body) {
    await api("surgeries", body)
    await refreshSurgeries()
  }

  async function updateSurgery(id, patch) {
    const updated = await api("surgeries/" + id, patch, "PATCH")
    setData(current => current ? {
      ...current,
      surgeries: current.surgeries.map(s => s.id === updated.id ? updated : s),
    } : current)
    return updated
  }

  async function addPreOp(surgeryId, body) {
    await api("surgeries/" + surgeryId + "/preops", body)
    await refreshSurgeries()
  }

  async function createSurgeryType(body) {
    const created = await api("surgery-types", body)
    setData(current => current ? {
      ...current,
      surgeryTypes: [...current.surgeryTypes, created].sort((a, b) => a.name.localeCompare(b.name, "es")),
    } : current)
    return created
  }

  async function archiveSurgeryType(typeId) {
    await api("surgery-types/" + typeId, undefined, "DELETE")
    setData(current => current ? {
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
      }}>Reintentar</button>
    </div>
  )
  if (!data) return <p role="status" className="text-sm text-slate-600">Cargando quirófano…</p>

  return (
    <SurgeryPage
      account={account}
      {...data}
      createSurgery={createSurgery}
      updateSurgery={updateSurgery}
      addPreOp={addPreOp}
      createSurgeryType={createSurgeryType}
      archiveSurgeryType={archiveSurgeryType}
    />
  )
}
