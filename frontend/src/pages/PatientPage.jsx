import React, { useState } from "react"
import { Link, useOutletContext, useParams } from "react-router-dom"
import {
  ArrowLeft, ArrowRight, CalendarSync, Mail, MessageCircle,
  Pencil, Plus, Syringe, TriangleAlert,
} from "lucide-react"
import { formatDay, localDay, states } from "../data/mockData"
import { ageWeight, shortDate, summary } from "../data/patients"
import PatientForm from "../components/PatientForm"
import AppointmentModal from "../components/appointments/AppointmentModal"

export default function PatientPage(props) {
  const { id } = useParams()
  const { toggle, mine } = useOutletContext()
  const patient = props.patients.find(p => p.id === id)
  return <>
    <div className="mb-6 flex items-center gap-3 text-sm text-slate-600">
      {toggle}
      <Link className="flex items-center gap-2 hover:text-teal-700" to="/pacientes">
        <ArrowLeft size={16}/>Volver a Pacientes
      </Link>
      {patient && <span className="truncate">/ {patient.pet}</span>}
    </div>
    {patient ? <Profile mine={mine} key={id} p={patient} {...props}/> : <p>Paciente no encontrado.</p>}
  </>
}

function Profile({ mine, p, patients, items, vets = [], shifts = [], save, update, owners, archive }) {
  const [editing, edit] = useState(false)
  const [appointment, schedule] = useState(null)
  const [notes, setNotes] = useState(p.notes || "")
  const [vaccines, showVaccines] = useState(false)
  const [message, notify] = useState("")
  const { visits, upcoming } = summary(p, items)
  const others = patients.filter(a => a.id !== p.id && a.ownerId === p.ownerId)
  const dirty = notes !== (p.notes || "")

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

  return <>
    <header className="mb-6 flex flex-wrap items-center gap-4 border-b pb-6">
      <div className="grid size-16 place-items-center rounded-full bg-teal-50 text-xl font-semibold text-teal-800">
        {p.pet.slice(0, 2).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-xs font-medium text-slate-600">{p.record}</p>
        <div className="my-1 flex flex-wrap items-center gap-3">
          <h1 className="break-all text-3xl font-semibold">{p.pet}</h1>
          {p.alert && (
            <span className="flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-xs text-amber-900">
              <TriangleAlert size={14}/>{p.alert}
            </span>
          )}
        </div>
        <p className="text-sm text-slate-600">
          {[p.species, p.breed, ageWeight(p), p.sex, p.neutered && "Castración: " + p.neutered].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="secondary" onClick={() => edit(true)}>
          <Pencil size={15}/>Editar
        </button>
        {!mine && save && (
          <button type="button" disabled={!vets.length} className="primary disabled:opacity-50"
            onClick={() => schedule({})}>
            <Plus size={16}/>Agendar turno
          </button>
        )}
      </div>
    </header>

    <div className="grid gap-6 text-sm xl:grid-cols-[7fr_13fr]">
      <div className="min-w-0 space-y-4">
        <section className="space-y-3 rounded-lg border p-5">
          <h2 className="font-semibold">Datos del tutor</h2>
          <p>{p.owner}</p>
          {p.phone && (
            <a className="flex items-center gap-2 text-teal-700" target="_blank" rel="noreferrer"
              href={"https://wa.me/" + p.phone.replace(/\D/g, "")}>
              <MessageCircle size={16}/>{p.phone}
            </a>
          )}
          {p.email && (
            <a className="flex items-center gap-2 break-all text-teal-700" href={"mailto:" + p.email}>
              <Mail size={16}/>{p.email}
            </a>
          )}
          {!!others.length && <div className="border-t pt-4">
            <h3 className="mb-2 text-xs text-slate-600">Otras mascotas del tutor</h3>
            {others.map(a => (
              <Link key={a.id} to={"/pacientes/" + a.id} className="flex items-center justify-between py-1 text-teal-700">
                {a.pet} · {a.species}<ArrowRight size={15}/>
              </Link>
            ))}
          </div>}
        </section>
        <section className="space-y-3 rounded-lg border p-5">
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
            if (window.confirm("¿Archivar a " + p.pet + "? La ficha dejará de aparecer en Pacientes. Se conservará el tutor.")) run(archive)
          }}>Archivar paciente</button>
        )}
      </div>

      <section className="min-w-0">
        <div className="mb-5 flex flex-wrap gap-4 border-b">
          {["Turnos y visitas", "Vacunas"].map((title, i) => (
            <button key={title} type="button" aria-pressed={vaccines === !!i}
              className="border-b-2 border-transparent pb-3 font-medium aria-pressed:border-teal-700 aria-pressed:text-teal-700"
              onClick={() => showVaccines(!!i)}>
              {title}
              {i === 1 && <span className="ml-1 rounded bg-slate-100 p-1 text-xs text-slate-600">Próximamente</span>}
            </button>
          ))}
        </div>

        {vaccines ? (
          <div className="rounded-lg border p-8 text-center">
            <Syringe className="mx-auto mb-4 text-teal-700"/>
            <h2 className="font-semibold">Carnet digital de vacunas</h2>
            <p className="mt-2 text-slate-600">Próximamente vas a poder registrar dosis, lotes y vencimientos.</p>
          </div>
        ) : <>
          {!upcoming.length && <p className="rounded-lg border bg-slate-50 p-5 text-slate-600">Sin turno próximo programado.</p>}
          {upcoming.map((a, i) => (
            <div key={a.id} className="mb-3 space-y-2 rounded-lg border border-teal-100 bg-teal-50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-medium text-teal-800">{i ? "Turno programado" : "Próximo turno"}</h2>
                <span className={"rounded-full px-2 py-1 text-xs " + states[a.status][2]}>{states[a.status][0]}</span>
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
    </div>

    {editing && (
      <PatientForm owners={owners} patient={p} close={() => edit(false)}
        submit={async values => { await update(values); edit(false) }}/>
    )}
    {appointment && (
      <AppointmentModal
        item={appointment}
        reschedule={Boolean(appointment._reschedule)}
        vets={vets}
        shifts={shifts}
        patients={patients}
        patientId={p.id}
        canEditSchedule={!mine}
        day={appointment.day || localDay()}
        vetId={appointment.vetId || vets[0]?.id}
        close={() => schedule(null)}
        submit={async payload => {
          await save(payload)
          notify("Turno guardado en la agenda.")
        }}
      />
    )}
  </>
}
