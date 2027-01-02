import LoadingState from "../components/LoadingState"
import NewPatientPage from "./NewPatientPage"
import React, { useEffect, useRef, useState } from "react"
import { useNavigate, useParams, useSearchParams } from "react-router-dom"
import { authenticatedRequest as api } from "../useSession"
import { normalizeAppointment } from "../data/appointments"
import PatientsPage from "./PatientsPage"
import PatientPage from "./PatientPage"

const PAGE_SIZE = 50

function profile(row) {
  return {
    id: row.id, record: row.record_number, pet: row.name, species: row.species, breed: row.breed, color: row.coat_color || "",
    ownerId: row.owner_id, owner: row.owner.full_name, phone: row.owner.phone, email: row.owner.email,
    ownerDocument: row.owner.document || "",
    birth: row.birth_date || "", weight: row.reference_weight_kg || "",
    sex: { male: "Macho", female: "Hembra", unknown: "" }[row.sex],
    neutered: row.neutered === null ? "" : row.neutered ? "Sí" : "No",
    notes: row.notes, alert: row.alert,
    deceasedOn: row.deceased_on || "", active: row.active !== false, visits: [],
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

function PatientsListView() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState(() => searchParams.get("q") || "")
  const [debounced, setDebounced] = useState(() => (searchParams.get("q") || "").trim())
  const [speciesFilter, setSpeciesFilter] = useState("all")
  const [statusFilter, setStatusFilter] = useState("active")
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [fetching, setFetching] = useState(true)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)
  const seq = useRef(0)

  const urlQuery = searchParams.get("q") || ""
  useEffect(() => {
    if (urlQuery) {
      setSearch(urlQuery)
      setDebounced(urlQuery.trim())
      setPage(1)
    }
  }, [urlQuery])

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim())
      setPage(1)
    }, 200)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const callId = ++seq.current
    setFetching(true)
    const params = new URLSearchParams({ page: String(page), page_size: String(PAGE_SIZE) })
    if (debounced) params.set("q", debounced)
    if (speciesFilter !== "all") params.set("species", speciesFilter)
    if (statusFilter === "deceased") params.set("status", "deceased")
    api("patients?" + params)
      .then(res => {
        if (callId !== seq.current) return
        setData({
          patients: res.results.map(profile),
          totalCount: res.count,
          page: res.page,
          totalPages: res.total_pages,
          pageSize: res.page_size,
        })
        setError("")
      })
      .catch(err => {
        if (callId === seq.current) setError(err.message)
      })
      .finally(() => {
        if (callId === seq.current) setFetching(false)
      })
  }, [page, debounced, speciesFilter, statusFilter, retry])

  if (error && !data) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
        <span>{error}</span>
        <button type="button" className="secondary" onClick={() => { setError(""); setRetry(n => n + 1) }}>
          Reintentar
        </button>
      </div>
    )
  }
  if (!data) return <LoadingState layout="list">Cargando pacientes…</LoadingState>

  return (
    <PatientsPage
      patients={data.patients}
      totalCount={data.totalCount}
      page={data.page}
      totalPages={data.totalPages}
      pageSize={data.pageSize}
      loading={fetching}
      error={error}
      search={search}
      onSearchChange={value => {
        setSearch(value)
        if (searchParams.has("q")) setSearchParams({}, { replace: true })
      }}
      speciesFilter={speciesFilter}
      onSpeciesChange={next => { setSpeciesFilter(next); setPage(1) }}
      statusFilter={statusFilter}
      onStatusChange={next => { setStatusFilter(next); setPage(1) }}
      onPageChange={setPage}
    />
  )
}

function PatientDetailView({ id, account }) {
  const navigate = useNavigate()
  const [state, setState] = useState(null)
  const [error, setError] = useState("")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    setState(null)
    setError("")
    Promise.all([
      api("patients/" + id),
      api("appointments?pet_id=" + id),
      api("encounters?pet_id=" + id),
      api("veterinarians"),
      api("shifts"),
      api("rooms"),
    ])
      .then(async ([row, appts, encs, vets, shifts, rooms]) => {
        if (!active) return
        const main = profile(row)
        let siblings = []
        if (main.ownerId) {
          try {
            const ownerPets = await api("patients?owner_id=" + main.ownerId + "&limit=30")
            siblings = ownerPets.filter(p => p.id !== main.id).map(profile)
          } catch {
            siblings = []
          }
        }
        if (active) {
          setState({
            patient: main,
            siblings,
            items: appts.map(normalizeAppointment),
            encounters: encs,
            vets,
            shifts,
            rooms,
          })
        }
      })
      .catch(err => {
        if (active) setError(err.message)
      })
    return () => { active = false }
  }, [id, retry])

  async function update(values) {
    const previous = state?.patient
    const changes = values.notesOnly ? { notes: values.notes } : payload(values, previous)
    const row = await api("patients/" + values.id, changes, "PATCH")
    const saved = profile(row)
    setState(current => current ? {
      ...current,
      patient: saved,
      siblings: current.siblings.map(s =>
        s.ownerId === saved.ownerId
          ? { ...s, owner: saved.owner, phone: saved.phone, email: saved.email, ownerDocument: saved.ownerDocument }
          : s
      ),
    } : current)
    return saved
  }

  async function saveAppointment({ id: apptId, create, patch }) {
    const row = apptId
      ? await api("appointments/" + apptId, patch, "PATCH")
      : await api("appointments", create)
    const appts = await api("appointments?pet_id=" + id)
    setState(current => current ? { ...current, items: appts.map(normalizeAppointment) } : current)
    return normalizeAppointment(row)
  }

  async function closeEncounter(encounterId) {
    const closed = await api("encounters/" + encounterId + "/close", {})
    const [appts, encs] = await Promise.all([
      api("appointments?pet_id=" + id),
      api("encounters?pet_id=" + id),
    ])
    setState(current => current ? { ...current, items: appts.map(normalizeAppointment), encounters: encs } : current)
    return closed
  }

  async function archive() {
    await api("patients/" + id, undefined, "DELETE")
    navigate("/pacientes", { replace: true })
  }

  async function markDeceased(deceasedOn) {
    const res = await api("patients/" + id + "/deceased", { deceased_on: deceasedOn })
    const saved = profile(res)
    const appts = await api("appointments?pet_id=" + id)
    setState(current => current ? {
      ...current,
      patient: saved,
      items: appts.map(normalizeAppointment),
    } : current)
    return {
      cancelledAppointments: res.cancelled_appointments || 0,
      cancelledReminders: res.cancelled_reminders || 0,
    }
  }

  async function restoreDeceased() {
    const res = await api("patients/" + id + "/restore", {})
    const saved = profile(res)
    setState(current => current ? { ...current, patient: saved } : current)
    return saved
  }

  if (error) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
        <span>{error}</span>
        <button type="button" className="secondary" onClick={() => { setError(""); setRetry(n => n + 1) }}>
          Reintentar
        </button>
      </div>
    )
  }
  if (!state) return <LoadingState layout="detail">Cargando paciente…</LoadingState>

  return (
    <PatientPage
      patients={[state.patient, ...state.siblings]}
      owners={[]}
      vets={state.vets}
      shifts={state.shifts}
      rooms={state.rooms}
      account={account}
      items={state.items}
      encounters={state.encounters}
      update={update}
      save={saveAppointment}
      closeEncounter={closeEncounter}
      archive={archive}
      markDeceased={markDeceased}
      restoreDeceased={restoreDeceased}
    />
  )
}

export default function PatientDirectory({ account }) {
  const { id } = useParams()

  async function createPatient(values) {
    const row = await api("patients", payload(values, null))
    return profile(row)
  }

  if (id === "nuevo") return <NewPatientPage update={createPatient}/>
  if (id) return <PatientDetailView key={id} id={id} account={account}/>
  return <PatientsListView/>
}
