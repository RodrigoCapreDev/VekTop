import React, { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { authenticatedRequest as api } from "../useSession"
import PatientsPage from "./PatientsPage"
import PatientPage from "./PatientPage"

function profile(row) {
  return {
    id: row.id, record: row.record_number, pet: row.name, species: row.species, breed: row.breed,
    ownerId: row.owner_id, owner: row.owner.full_name, phone: row.owner.phone, email: row.owner.email,
    birth: row.birth_date || "", weight: row.reference_weight_kg || "",
    sex: { male: "Macho", female: "Hembra", unknown: "" }[row.sex],
    neutered: row.neutered === null ? "" : row.neutered ? "Sí" : "No",
    notes: row.notes, alert: row.alert, visits: [],
  }
}

function payload(p, previous) {
  const data = {
    name: p.pet, species: p.species, breed: p.breed, birth_date: p.birth || null,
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
    if (Object.keys(changes).length) data.owner = changes
  }
  return data
}

export default function PatientDirectory() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [directory, setDirectory] = useState(null)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([api("patients"), api("owners")]).then(([rows, owners]) => {
      if (active) setDirectory({ patients: rows.map(profile), owners })
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [retry])

  async function update(values) {
    const previous = directory.patients.find(p => p.id === values.id)
    const changes = values.notesOnly ? { notes: values.notes } : payload(values, previous)
    const row = values.id
      ? await api("patients/" + values.id, changes, "PATCH")
      : await api("patients", changes)
    const saved = profile(row)
    setDirectory(current => {
      const patients = current.patients.filter(p => p.id !== saved.id).map(p =>
        p.ownerId === saved.ownerId ? { ...p, owner: saved.owner, phone: saved.phone, email: saved.email } : p)
      const owners = current.owners.filter(o => o.id !== saved.ownerId)
      return {
        patients: [...patients, saved].sort((a,b) => a.pet.localeCompare(b.pet, "es")),
        owners: [...owners, row.owner].sort((a,b) => a.full_name.localeCompare(b.full_name, "es")),
      }
    })
    return saved
  }

  async function archive() {
    await api("patients/" + id, undefined, "DELETE")
    setDirectory(current => ({ ...current, patients: current.patients.filter(p => p.id !== id) }))
    navigate("/pacientes", { replace: true })
  }

  if (error) return <div role="alert">{error} <button className="secondary" onClick={() => {
    setError("")
    setRetry(n => n + 1)
  }}>Reintentar</button></div>
  if (!directory) return <p role="status">Cargando pacientes…</p>
  return id
    ? <PatientPage {...directory} items={[]} update={update} archive={archive}/>
    : <PatientsPage {...directory} update={update}/>
}
