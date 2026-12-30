import React, { useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { authenticatedRequest as api } from "../useSession"
import ClientsPage from "./ClientsPage"
import ClientPage from "./ClientPage"

const byName = (a, b) => a.full_name.localeCompare(b.full_name, "es")

export default function ClientDirectory() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    Promise.all([api("clients"), api("patients")]).then(([clients, patients]) => {
      if (active) setData({ clients, patients })
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [retry])

  async function saveClient(values) {
    const body = {
      full_name: values.full_name.trim(),
      phone: values.phone.trim(),
      email: (values.email || "").trim(),
      document: (values.document || "").trim(),
    }
    const saved = values.id
      ? await api("clients/" + values.id, body, "PATCH")
      : await api("clients", body)
    setData(current => ({
      ...current,
      clients: [...current.clients.filter(c => c.id !== saved.id), saved].sort(byName),
    }))
    return saved
  }

  async function archiveClient(clientId) {
    await api("clients/" + clientId, undefined, "DELETE")
    setData(current => ({
      ...current,
      clients: current.clients.filter(c => c.id !== clientId),
    }))
    navigate("/clientes", { replace: true })
  }

  async function addPetForClient(clientId, values) {
    const body = {
      name: values.pet,
      species: values.species,
      breed: values.breed,
      birth_date: values.birth || null,
      reference_weight_kg: values.weight || null,
      alert: values.alert,
      sex: { Macho: "male", Hembra: "female" }[values.sex] || "unknown",
      neutered: values.neutered ? values.neutered === "Sí" : null,
      owner_id: clientId,
    }
    const saved = await api("patients", body)
    setData(current => ({
      clients: current.clients.map(c => c.id === clientId
        ? { ...c, pets_count: (c.pets_count || 0) + 1 }
        : c),
      patients: [...current.patients, saved].sort((a, b) => a.name.localeCompare(b.name, "es")),
    }))
    return saved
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
  if (!data) return <p role="status" className="text-sm text-slate-600">Cargando clientes…</p>

  return id
    ? <ClientPage
        clients={data.clients}
        patients={data.patients}
        saveClient={saveClient}
        archiveClient={archiveClient}
        addPetForClient={addPetForClient}
      />
    : <ClientsPage
        clients={data.clients}
        patients={data.patients}
        saveClient={saveClient}
      />
}
