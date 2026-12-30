import LoadingState from "../components/LoadingState"
import React, { useEffect, useState } from "react"
import { authenticatedRequest as api } from "../useSession"
import ShiftsPage from "./ShiftsPage"

const byName = (a, b) => a.name.localeCompare(b.name, "es")

export default function ScheduleDirectory({ readOnly = false }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([api("veterinarians"), api("rooms"), api("shifts")]).then(([vets, rooms, shifts]) => {
      if (active) setData({ vets, rooms, shifts })
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [retry])

  async function saveShifts(rows) {
    const payload = {
      shifts: rows.map(r => ({
        weekday: r.weekday,
        veterinarian_id: r.veterinarian_id,
        room_id: r.room_id,
        start_local: r.start_local,
        end_local: r.end_local,
        slot_minutes: Number(r.slot_minutes) || 30,
      })),
    }
    const saved = await api("shifts", payload, "PUT")
    setData(current => ({ ...current, shifts: saved }))
    return saved
  }

  async function saveRoom(values) {
    const body = { name: values.name.trim(), kind: values.kind }
    const saved = values.id
      ? await api("rooms/" + values.id, body, "PATCH")
      : await api("rooms", body)
    setData(current => ({
      ...current,
      rooms: [...current.rooms.filter(r => r.id !== saved.id), saved].sort(byName),
    }))
    return saved
  }

  async function archiveRoom(roomId) {
    await api("rooms/" + roomId, undefined, "DELETE")
    setData(current => ({
      ...current,
      rooms: current.rooms.filter(r => r.id !== roomId),
    }))
  }

  if (error) return <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
    <span>{error}</span>
    <button type="button" className="secondary" onClick={() => {
      setError("")
      setRetry(n => n + 1)
    }}>Reintentar</button>
  </div>
  if (!data) return <LoadingState layout="schedule">Cargando horarios y consultorios…</LoadingState>
  return <ShiftsPage
    vets={data.vets}
    rooms={data.rooms}
    shifts={data.shifts}
    readOnly={readOnly}
    saveShifts={saveShifts}
    saveRoom={saveRoom}
    archiveRoom={archiveRoom}
  />
}
