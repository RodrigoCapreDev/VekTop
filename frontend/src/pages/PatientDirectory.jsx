import LoadingState from "../components/LoadingState"
import NewPatientPage from "./NewPatientPage"
import React, { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { authenticatedRequest as api } from "../useSession"
import { normalizeAppointment } from "../data/appointments"
import PatientsPage from "./PatientsPage"
import PatientPage from "./PatientPage"

function profile(row) {
  return {
    id: row.id, record: row.record_number, pet: row.name, species: row.species, breed: row.breed, color: row.coat_color || "",
    ownerId: row.owner_id, owner: row.owner.full_name, phone: row.owner.phone, email: row.owner.email,
    ownerDocument: row.owner.document || "",
    birth: row.birth_date || "", weight: row.reference_weight_kg || "",
    sex: { male: "Macho", female: "Hembra", unknown: "" }[row.sex],
    neutered: row.neutered === null ? "" : row.neutered ? "Sí" : "No",
    notes: row.notes, alert: row.alert, visits: [],
  }
}

function payload(p, previous) {
  const data = {
    name: p.pet, species: p.species, breed: p.breed, coat_color: p.color, birth_date: p.birth || null,
    reference_weight_kg: p.weight || null, alert: p.alert,
    sex: { Macho: "male", Hembra: "female" }[p.sex] || "unknown",
    neutered: p.neutered ? p.neutered === "Sí" : null,
  }
  if (p.ownerId) data.owner_id = p.ownerId
  if (!p.ownerId || previous) {
    const changes = {}
    if (p.owner !== previous?.owner) changes.full_name = p.owner
    if (p.phone !== previous?.phone) changes.phone = p.phone
    if (p.email !== previous?.email) changes.email = p.email
    const nextDoc = (p.document ?? "").trim()
    if (nextDoc !== (previous?.ownerDocument ?? "")) changes.document = nextDoc
    if (Object.keys(changes).length) data.owner = changes
  }
  return data
}

export default function PatientDirectory({ account }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [directory, setDirectory] = useState(null)
  const [items, setItems] = useState([])
  const [encounters, setEncounters] = useState([])
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const [apptRefresh, setApptRefresh] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([api("patients"), api("clients"), api("veterinarians"), api("shifts"), api("rooms")]).then(
      ([rows, owners, vets, shifts, rooms]) => {
        if (active) setDirectory({ patients: rows.map(profile), owners, vets, shifts, rooms })
      }
    ).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    if (!id || id === "nuevo" || !directory) {
      setItems([])
      setEncounters([])
      return
    }
    let active = true
    Promise.all([
      api("appointments?pet_id=" + id),
      api("encounters?pet_id=" + id),
    ]).then(([appts, encs]) => {
      if (active) {
        setItems(appts.map(normalizeAppointment))
        setEncounters(encs)
      }
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [id, directory, apptRefresh])

  async function update(values) {
    const previous = directory.patients.find(p => p.id === values.id)
    const changes = values.notesOnly ? { notes: values.notes } : payload(values, previous)
    const row = values.id
      ? await api("patients/" + values.id, changes, "PATCH")
      : await api("patients", changes)
    const saved = profile(row)
    setDirectory(current => {
      const patients = current.patients.filter(p => p.id !== saved.id).map(p =>
        p.ownerId === saved.ownerId
          ? { ...p, owner: saved.owner, phone: saved.phone, email: saved.email, ownerDocument: saved.ownerDocument }
          : p)
      const owners = current.owners.filter(o => o.id !== saved.ownerId)
      return {
        ...current,
        patients: [...patients, saved].sort((a, b) => a.pet.localeCompare(b.pet, "es")),
        owners: [...owners, row.owner].sort((a, b) => a.full_name.localeCompare(b.full_name, "es")),
      }
    })
    return saved
  }

  async function saveAppointment({ id: apptId, create, patch }) {
    const row = apptId
      ? await api("appointments/" + apptId, patch, "PATCH")
      : await api("appointments", create)
    setApptRefresh(n => n + 1)
    return normalizeAppointment(row)
  }

  function syncWeightFromEncounter(enc) {
    const w = enc?.latest_note?.signed_at ? enc.latest_note.weight_kg : null
    if (!w) return
    setDirectory(current => current ? {
      ...current,
      patients: current.patients.map(p => p.id === enc.pet_id ? { ...p, weight: String(Number(w).toFixed(2)) } : p),
    } : current)
  }

  async function createEncounter(body) {
    const created = await api("encounters", body)
    syncWeightFromEncounter(created)
    setApptRefresh(n => n + 1)
    return created
  }

  async function saveClinicalNote(encounterId, body) {
    const updated = await api("encounters/" + encounterId + "/notes", body)
    syncWeightFromEncounter(updated)
    setApptRefresh(n => n + 1)
    return updated
  }

  async function closeEncounter(encounterId) {
    const closed = await api("encounters/" + encounterId + "/close", {})
    setApptRefresh(n => n + 1)
    return closed
  }

  async function archive() {
    await api("patients/" + id, undefined, "DELETE")
    setDirectory(current => ({ ...current, patients: current.patients.filter(p => p.id !== id) }))
    navigate("/pacientes", { replace: true })
  }

  if (error) return <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
    <span>{error}</span>
    <button type="button" className="secondary" onClick={() => {
      setError("")
      setRetry(n => n + 1)
      setApptRefresh(n => n + 1)
    }}>Reintentar</button>
  </div>
  if (!directory) return <LoadingState layout={id ? "detail" : "list"}>Cargando pacientes…</LoadingState>
  if (id === "nuevo") return <NewPatientPage owners={directory.owners} update={update}/>
  return id
    ? <PatientPage
        {...directory}
        account={account}
        items={items}
        encounters={encounters}
        update={update}
        save={saveAppointment}
        createEncounter={createEncounter}
        saveClinicalNote={saveClinicalNote}
        closeEncounter={closeEncounter}
        archive={archive}
      />
    : <PatientsPage patients={directory.patients}/>
}
