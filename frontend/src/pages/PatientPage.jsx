import React, { useEffect, useState } from "react"
import { authenticatedRequest as api } from "../useSession"
import { Link, useOutletContext, useParams, useSearchParams } from "react-router-dom"
import {
  ArrowLeft, ArrowRight, CalendarSync, Cat, Dog, IdCard, Mail,
  MessageCircle, Pencil, Plus, Syringe, TriangleAlert, User, Zap,
} from "lucide-react"
import { formatDay, localDay, states } from "../data/mockData"
import { shortDate, summary } from "../data/patients"
import PatientForm from "../components/PatientForm"
import AppointmentModal from "../components/appointments/AppointmentModal"
import WaitTimer, { OverbookingBadge } from "../components/appointments/WaitTimer"
import ClinicalHistoryPanel from "../components/clinical/ClinicalHistoryPanel"

function VaccinationHistory({ patientId }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState("")
  useEffect(() => {
    let active = true
    api("patients/" + patientId + "/vaccinations")
      .then(data => { if (active) setRows(data) })
      .catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [patientId])
  if (error) return <p role="alert" className="text-red-700">{error}</p>
  if (!rows) return <p role="status">Cargando carnet…</p>
  return <section className="rounded-xl border bg-white p-5">
    <h2 className="mb-3 flex items-center gap-2 font-semibold"><Syringe size={18} className="text-teal-700"/>Carnet de vacunas</h2>
    {!rows.length && <p className="text-slate-600">Sin dosis registradas.</p>}
    {rows.map(row => <div key={row.id} className="flex flex-wrap justify-between gap-3 border-t py-3">
      <div><strong>{row.vaccine__name}</strong>
        <p className="text-xs text-slate-600">{[row.source === "clinic" ? "En clínica" : "Informada", row.dose, row.lot && "Lote " + row.lot].filter(Boolean).join(" · ")}</p>
      </div>
      <div>{shortDate(row.administered_on)}
        {row.next_due_on && <p className="text-xs text-teal-800">Próxima dosis {shortDate(row.next_due_on)}</p>}
      </div>
    </div>)}
  </section>
}

function ageLabel(birth) {
  if (!birth) return "Sin dato"
  const date = localDay()
  const years = Number(date.slice(0, 4)) - Number(birth.slice(0, 4)) - Number(date.slice(5) < birth.slice(5))
  if (years >= 1) return years === 1 ? "1 año" : years + " años"
  const months = (Number(date.slice(0, 4)) - Number(birth.slice(0, 4))) * 12 +
    (Number(date.slice(5, 7)) - Number(birth.slice(5, 7))) -
    Number(date.slice(8, 10) < birth.slice(8, 10))
  if (months <= 0) return "Menos de 1 mes"
  return months === 1 ? "1 mes" : months + " meses"
}

export default function PatientPage(props) {
  const { id } = useParams()
  const { toggle, mine } = useOutletContext()
  const patient = props.patients.find(p => p.id === id)
  return <div className="mx-auto w-full max-w-6xl shrink-0 pb-6">
    <div className="mb-4 flex items-center gap-3 text-sm text-slate-600">
      {toggle}
      <Link className="flex items-center gap-2 hover:text-teal-700" to="/pacientes">
        <ArrowLeft size={16}/>Volver a Pacientes
      </Link>
      {patient && <span className="truncate">/ {patient.pet}</span>}
    </div>
    {patient ? <Profile mine={mine} key={id} p={patient} {...props}/> : <p>Paciente no encontrado.</p>}
  </div>
}

function Profile({
  mine,
  account,
  p,
  patients,
  items,
  encounters = [],
  vets = [],
  shifts = [],
  rooms = [],
  save,
  update,
  owners,
  createEncounter,
  saveClinicalNote,
  closeEncounter,
  archive,
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialEncounterId = searchParams.get("consulta")
  const [editing, edit] = useState(false)
  const [appointment, schedule] = useState(null)
  const [notes, setNotes] = useState(p.notes || "")
  const [activeTab, setActiveTab] = useState("history")
  const [message, notify] = useState("")

  useEffect(() => {
    if (initialEncounterId) setActiveTab("history")
  }, [initialEncounterId])

  function clearInitialEncounter() {
    const next = new URLSearchParams(searchParams)
    next.delete("consulta")
    setSearchParams(next, { replace: true })
  }
  const { visits, upcoming } = summary(p, items)
  const others = patients.filter(a => a.id !== p.id && a.ownerId === p.ownerId)
  const dirty = notes !== (p.notes || "")
  const SpeciesIcon = p.species === "Gato" ? Cat : Dog

  const [failure, setFailure] = useState("")
  const [saving, setSaving] = useState(false)
  async function run(action) {
    setSaving(true)
    setFailure("")
    try {
      await action()
    } catch (err) {
      setFailure(err.message)
    } finally {
      setSaving(false)
    }
  }

  const carnetFields = [
    ["Especie", p.species || "Sin dato", ""],
    ["Raza", p.breed || "Sin dato", ""],
    ["Color", p.color || "Sin dato", ""],
    ["Edad", ageLabel(p.birth), p.birth ? shortDate(p.birth) : ""],
    ["Peso de ref.", p.weight ? Number(p.weight).toLocaleString("es-AR") + " kg" : "Sin dato", ""],
    ["Sexo", p.sex || "Sin dato", ""],
    ["Castración", p.neutered || "Sin dato", ""],
  ]

  return <>
    {/* Header tipo carnet del paciente */}
    <header className="mb-6 shrink-0 overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-teal-700 to-teal-800 px-5 py-2.5 text-xs text-teal-50">
        <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-wider">
          <IdCard size={15}/>Carnet del paciente
        </span>
        <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono font-semibold text-white">
          {p.record}
        </span>
      </div>

      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative grid size-16 shrink-0 place-items-center rounded-2xl border border-teal-100 bg-teal-50 text-teal-800">
            <SpeciesIcon size={30}/>
          </div>
          <div className="min-w-0 flex-1 basis-56">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                {p.pet}
              </h1>
              {p.alert && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
                  <TriangleAlert size={14}/>{p.alert}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm text-slate-600">
              {[p.species, p.breed].filter(Boolean).join(" · ")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="secondary" onClick={() => edit(true)}>
              <Pencil size={15}/>Editar
            </button>
            {mine && save && (
              <button type="button" disabled={!vets.length || !rooms.length} className="primary disabled:opacity-50"
                onClick={() => schedule({ _overbooking: true })}>
                <Zap size={16}/>Sobreturno
              </button>
            )}
            {!mine && save && (
              <button type="button" disabled={!vets.length} className="primary disabled:opacity-50"
                onClick={() => schedule({})}>
                <Plus size={16}/>Agendar turno
              </button>
            )}
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3 border-t pt-4 text-sm">
          {carnetFields.map(([label, value, sub]) => (
            <div key={label} className="rounded-lg bg-slate-50 px-3 py-2">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</dt>
              <dd className="mt-0.5 font-semibold text-slate-900">
                {value}
                {sub && <span className="block text-xs font-normal text-slate-500">{sub}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t bg-slate-50 px-5 py-3 text-xs text-slate-700 sm:px-6">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
          <User size={14} className="text-teal-700"/>
          Cliente:
          <Link to={"/clientes/" + p.ownerId} className="text-teal-800 hover:underline">
            {p.owner}
          </Link>
          {p.ownerDocument && <span className="font-normal text-slate-500">· DNI {p.ownerDocument}</span>}
        </span>
        {p.phone && (
          <a className="inline-flex items-center gap-1.5 font-medium text-teal-700 hover:underline"
            target="_blank" rel="noreferrer" href={"https://wa.me/" + p.phone.replace(/\D/g, "")}>
            <MessageCircle size={14}/>{p.phone}
          </a>
        )}
        {p.email && (
          <a className="inline-flex items-center gap-1.5 break-all text-teal-700 hover:underline"
            href={"mailto:" + p.email}>
            <Mail size={14}/>{p.email}
          </a>
        )}
        {!!others.length && (
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <span className="text-slate-500">Otras mascotas:</span>
            {others.map(a => (
              <Link key={a.id} to={"/pacientes/" + a.id}
                className="inline-flex items-center gap-1 rounded-full border bg-white px-2.5 py-0.5 font-medium text-teal-800 hover:border-teal-300 hover:bg-teal-50">
                {a.pet} ({a.species})<ArrowRight size={12}/>
              </Link>
            ))}
          </div>
        )}
      </div>
    </header>

    {/* Contenido debajo del carnet */}
    <div className="grid gap-6 text-sm xl:grid-cols-[13fr_7fr]">
      <section className="min-w-0">
        <div className="mb-5 flex flex-wrap gap-5 border-b">
          {[
            ["history", "Historia clínica", encounters.length],
            ["visits", "Turnos y visitas", upcoming.length],
            ["vaccines", "Vacunas", null],
          ].map(([key, title, count]) => (
            <button key={key} type="button" aria-pressed={activeTab === key}
              className="flex items-center gap-1.5 border-b-2 border-transparent pb-3 font-medium text-slate-600 hover:text-slate-900 aria-pressed:border-teal-700 aria-pressed:text-teal-700"
              onClick={() => setActiveTab(key)}>
              {title}
              {count !== null && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{count}</span>
              )}
            </button>
          ))}
        </div>

        {activeTab === "history" && (
          <ClinicalHistoryPanel
            patient={p}
            account={account}
            encounters={encounters}
            appointments={items}
            vets={vets}
            rooms={rooms}
            initialEncounterId={initialEncounterId}
            onConsumedInitialEncounter={clearInitialEncounter}
            onCreateEncounter={createEncounter}
            onSaveNote={saveClinicalNote}
            onCloseEncounter={closeEncounter}
          />
        )}

        {activeTab === "vaccines" && <VaccinationHistory patientId={p.id}/>}

        {activeTab === "visits" && <>
          {!upcoming.length && <p className="rounded-lg border bg-slate-50 p-5 text-slate-600">Sin turno próximo programado.</p>}
          {upcoming.map((a, i) => (
            <div key={a.id} className="mb-3 space-y-2 rounded-lg border border-teal-100 bg-teal-50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-medium text-teal-800">{i ? "Turno programado" : "Próximo turno"}</h2>
                  {a.isOverbooking && <OverbookingBadge compact/>}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {a.status === "waiting" && a.waitingSince && (
                    <WaitTimer since={a.waitingSince} compact/>
                  )}
                  <span className={"rounded-full px-2 py-1 text-xs " + states[a.status][2]}>{states[a.status][0]}</span>
                </div>
              </div>
              <p className="text-lg font-semibold first-letter:uppercase">
                {formatDay(a.day)} · {a.start}–{a.end} h
              </p>
              <div>
                <p className="font-medium text-slate-900">{a.vetName}</p>
                {a.vetSpecialty && <p className="text-xs text-teal-700">{a.vetSpecialty}</p>}
              </div>
              <p className="text-slate-700">{a.room} · {a.reason}</p>
              {a.notes && <p className="text-xs text-slate-600">Notas: {a.notes}</p>}
              {!mine && a.status !== "waiting" && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <button type="button" className="secondary" onClick={() => schedule({ ...a, _reschedule: true })}>
                    <CalendarSync size={15}/>Reprogramar
                  </button>
                  {a.surgeryId && (
                    <Link to="/quirofano" className="secondary">Ver en Quirófano</Link>
                  )}
                </div>
              )}
            </div>
          ))}
          {message && <p role="status" className="my-2 text-xs text-teal-700">{message}</p>}

          <h2 className="my-5 text-base font-semibold">Historial de visitas</h2>
          {!visits.length && <p className="text-slate-600">Todavía no hay visitas atendidas registradas.</p>}
          {visits.map(a => (
            <article key={a.id} className="relative ml-1 border-l pb-6 pl-5">
              <span className="absolute -left-1 top-1 size-2 rounded-full bg-teal-700"/>
              <time className="text-xs text-slate-600">{shortDate(a.day)} · {a.start} h</time>
              <h3 className="my-1 font-semibold">{a.reason}</h3>
              <p className="text-xs font-medium text-slate-800">{a.vetName}</p>
              {a.vetSpecialty && <p className="text-xs text-teal-700">{a.vetSpecialty}</p>}
              <p className="mt-1 text-xs text-slate-500">{a.room}</p>
              {a.notes && <p className="mt-2 text-slate-600">{a.notes}</p>}
            </article>
          ))}
        </>}
      </section>

      <aside className="min-w-0 space-y-4">
        <section className="space-y-3 rounded-xl border bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="notes" className="font-semibold">Notas importantes</label>
            <span className="text-xs text-teal-700" aria-live="polite">{dirty ? "Sin guardar" : "Guardado"}</span>
          </div>
          <textarea id="notes" className="field min-h-36 resize-y" value={notes} onChange={e => setNotes(e.target.value)}/>
          <button type="button" disabled={!dirty || saving} className="secondary disabled:opacity-60"
            onClick={() => run(() => update({ id: p.id, notes, notesOnly: true }))}>
            Guardar notas
          </button>
        </section>
        {failure && <p role="alert" className="text-red-700">{failure}</p>}
        {archive && (
          <button type="button" disabled={saving} className="secondary text-red-700" onClick={() => {
            if (window.confirm("¿Archivar a " + p.pet + "? La ficha dejará de aparecer en Pacientes. Se conservará el cliente.")) run(archive)
          }}>Archivar paciente</button>
        )}
      </aside>
    </div>

    {editing && (
      <PatientForm owners={owners} patient={p} close={() => edit(false)}
        submit={async values => { await update(values); edit(false) }}/>
    )}
    {appointment && (
      <AppointmentModal
        item={appointment}
        reschedule={Boolean(appointment._reschedule)}
        initialOverbooking={Boolean(appointment._overbooking)}
        vets={vets}
        shifts={shifts}
        rooms={rooms}
        patients={patients}
        patientId={p.id}
        mine={mine}
        canEditSchedule={!mine}
        day={appointment.day || localDay()}
        vetId={appointment.vetId || (mine ? account?.veterinarian_id : vets[0]?.id)}
        close={() => schedule(null)}
        submit={async payload => {
          await save(payload)
          notify("Turno guardado.")
        }}
      />
    )}
  </>
}
