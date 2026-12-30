import React, { useState } from "react"
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom"
import {
  ArrowLeft, ArrowRight, Cat, Dog, IdCard, Mail, MessageCircle,
  Pencil, Plus, TriangleAlert, User,
} from "lucide-react"
import { ClientForm } from "./ClientsPage"
import PatientForm from "../components/PatientForm"

export default function ClientPage({ clients, patients, saveClient, archiveClient, addPetForClient }) {
  const { id } = useParams()
  const { toggle } = useOutletContext()
  const navigate = useNavigate()
  const client = clients.find(c => c.id === id)

  const [editing, setEditing] = useState(false)
  const [addingPet, setAddingPet] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  if (!client) {
    return (
      <div className="mx-auto w-full max-w-5xl shrink-0">
        <div className="mb-4 flex items-center gap-3 text-sm text-slate-600">
          {toggle}
          <Link className="flex items-center gap-2 hover:text-teal-700" to="/clientes">
            <ArrowLeft size={16}/>Volver a Clientes
          </Link>
        </div>
        <p>Cliente no encontrado.</p>
      </div>
    )
  }

  const clientPets = patients.filter(p => p.owner_id === client.id)

  async function handleArchive() {
    if (!window.confirm(`¿Archivar al cliente ${client.full_name}?`)) return
    setBusy(true)
    setError("")
    try {
      await archiveClient(client.id)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl shrink-0 pb-6">
      <div className="mb-4 flex items-center gap-3 text-sm text-slate-600">
        {toggle}
        <Link className="flex items-center gap-2 hover:text-teal-700" to="/clientes">
          <ArrowLeft size={16}/>Volver a Clientes
        </Link>
        <span className="truncate">/ {client.full_name}</span>
      </div>

      {/* Carnet del cliente */}
      <header className="mb-6 shrink-0 overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-slate-800 to-teal-800 px-5 py-2.5 text-xs text-teal-50">
          <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-wider">
            <IdCard size={15}/>Ficha de cliente
          </span>
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-medium text-white">
            {clientPets.length === 0
              ? "Sin mascotas · Mostrador"
              : clientPets.length === 1
                ? "1 mascota"
                : `${clientPets.length} mascotas`}
          </span>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="grid size-16 shrink-0 place-items-center rounded-2xl border border-teal-100 bg-teal-50 text-teal-800">
              <User size={28}/>
            </div>
            <div className="min-w-0 flex-1 basis-56">
              <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                {client.full_name}
              </h1>
              <p className="mt-0.5 text-sm text-slate-600">
                {client.document ? `DNI / CUIT: ${client.document}` : "Sin documento registrado"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="secondary" onClick={() => setEditing(true)}>
                <Pencil size={15}/>Editar cliente
              </button>
              <button type="button" className="primary" onClick={() => setAddingPet(true)}>
                <Plus size={16}/>Agregar mascota
              </button>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3 border-t pt-4 text-sm">
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Teléfono</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {client.phone ? (
                  <a href={"https://wa.me/" + client.phone.replace(/\D/g, "")} target="_blank" rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-teal-700 hover:underline">
                    <MessageCircle size={14}/>{client.phone}
                  </a>
                ) : "Sin dato"}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Correo electrónico</dt>
              <dd className="mt-0.5 break-all font-semibold text-slate-900">
                {client.email ? (
                  <a href={"mailto:" + client.email} className="inline-flex items-center gap-1.5 text-teal-700 hover:underline">
                    <Mail size={14}/>{client.email}
                  </a>
                ) : "Sin dato"}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">DNI / CUIT</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">{client.document || "Sin dato"}</dd>
            </div>
          </dl>
        </div>
      </header>

      {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">{error}</p>}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Mascotas asociadas</h2>
          <button type="button" disabled={busy} className="secondary text-xs text-red-700"
            onClick={handleArchive}>Archivar cliente</button>
        </div>

        {!clientPets.length ? (
          <div className="rounded-xl border bg-slate-50 p-8 text-center text-sm text-slate-600">
            <p className="font-medium text-slate-800">Este cliente todavía no tiene mascotas registradas.</p>
            <p className="mt-1 text-xs text-slate-600">
              Puede operar para compras de mostrador o farmacia, o podés vincularle su primera mascota ahora.
            </p>
            <button type="button" className="primary mt-4" onClick={() => setAddingPet(true)}>
              <Plus size={16}/>Agregar mascota
            </button>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {clientPets.map(p => {
              const Icon = p.species === "Gato" ? Cat : Dog
              return (
                <Link key={p.id} to={"/pacientes/" + p.id}
                  className="flex items-center gap-3.5 rounded-xl border bg-white p-4 transition hover:border-teal-300 hover:bg-teal-50/40">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800">
                    <Icon size={22}/>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-semibold text-slate-900">{p.name}</h3>
                      <span className="text-xs text-slate-500">{p.record_number}</span>
                    </div>
                    <p className="truncate text-xs text-slate-600">
                      {[p.species, p.breed].filter(Boolean).join(" · ")}
                    </p>
                    {p.alert && (
                      <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-900">
                        <TriangleAlert size={11}/>{p.alert}
                      </p>
                    )}
                  </div>
                  <ArrowRight size={16} className="shrink-0 text-teal-700"/>
                </Link>
              )
            })}
          </div>
        )}
      </section>

      {editing && (
        <ClientForm client={client} close={() => setEditing(false)} submit={saveClient}/>
      )}
      {addingPet && (
        <PatientForm
          owners={clients}
          patient={{ ownerId: client.id, owner: client.full_name, phone: client.phone, email: client.email }}
          lockClient
          close={() => setAddingPet(false)}
          submit={async values => {
            const created = await addPetForClient(client.id, values)
            setAddingPet(false)
            navigate("/pacientes/" + created.id)
          }}
        />
      )}
    </div>
  )
}
