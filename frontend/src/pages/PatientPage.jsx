import CounterSaleModal from "../components/billing/CounterSaleModal"
import useFloatingPicker from "../components/useFloatingPicker"
import React, { useEffect, useId, useRef, useState } from "react"
import { authenticatedRequest as api } from "../useSession"
import { Link, Navigate, useOutletContext, useParams, useSearchParams } from "react-router-dom"
import {
  Archive, Ellipsis, ReceiptText, ArrowLeft, ArrowRight, CalendarSync, Cat, Dog, IdCard, Mail,
  MessageCircle, Pencil, Plus, RotateCcw, Syringe, TriangleAlert, User, X, Zap,
} from "lucide-react"
import { formatDay, localDay, states } from "../data/mockData"
import { shortDate, summary } from "../data/patients"
import { isCatSpecies } from "../data/remoteSearch"
import DateTimeField from "../components/DateTimeField"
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

function ageLabel(birth, refDate = localDay()) {
  if (!birth) return "Sin dato"
  const date = refDate || localDay()
  const years = Number(date.slice(0, 4)) - Number(birth.slice(0, 4)) - Number(date.slice(5) < birth.slice(5))
  if (years >= 1) return years === 1 ? "1 año" : years + " años"
  const months = (Number(date.slice(0, 4)) - Number(birth.slice(0, 4))) * 12 +
    (Number(date.slice(5, 7)) - Number(birth.slice(5, 7))) -
    Number(date.slice(8, 10) < birth.slice(8, 10))
  if (months <= 0) return "Menos de 1 mes"
  return months === 1 ? "1 mes" : months + " meses"
}

function DeceasedDialog({ pet, close, submit }) {
  const ref = useRef(null)
  const idPrefix = useId()
  const [deceasedOn, setDeceasedOn] = useState(localDay)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => { ref.current.showModal() }, [])

  async function handleConfirm(e) {
    e.preventDefault()
    if (!deceasedOn) {
      setError("Indicá la fecha de fallecimiento.")
      return
    }
    setBusy(true)
    setError("")
    try {
      await submit(deceasedOn)
      ref.current.close()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} aria-labelledby={idPrefix + "-title"} onClose={close}
      className="panel m-auto w-[min(94vw,460px)] backdrop:bg-slate-900/35">
      <form className="grid gap-4 text-sm" onSubmit={handleConfirm}>
        <div className="flex items-center justify-between">
          <h2 id={idPrefix + "-title"} className="text-lg font-semibold text-slate-900">
            Registrar fallecimiento
          </h2>
          <button type="button" aria-label="Cerrar" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            onClick={() => ref.current.close()}><X size={18}/></button>
        </div>

        <p className="text-slate-600">
          Se registrará a <strong className="text-slate-900">{pet.pet}</strong> como fallecido. La historia clínica y las vacunas seguirán disponibles para consulta.
        </p>

        <div>
          <label htmlFor={idPrefix + "-date"} className="block font-medium text-slate-700">
            Fecha de fallecimiento
          </label>
          <DateTimeField
            id={idPrefix + "-date"}
            type="date"
            required
            max={localDay()}
            min={pet.birth || undefined}
            value={deceasedOn}
            onChange={e => setDeceasedOn(e.target.value)}
            className="field mt-1.5"
          />
        </div>

        <p className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
          Los turnos futuros pendientes y sus recordatorios por correo se cancelarán automáticamente. No se podrán agendar nuevos turnos para este paciente.
        </p>

        {error && <p role="alert" className="text-red-700">{error}</p>}

        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" className="secondary" disabled={busy} onClick={() => ref.current.close()}>
            Cancelar
          </button>
          <button type="submit" disabled={busy} className="primary bg-slate-800! hover:bg-slate-900! disabled:opacity-50">
            {busy ? "Guardando…" : "Confirmar fallecimiento"}
          </button>
        </div>
      </form>
    </dialog>
  )
}

export default function PatientPage(props) {
  const { id } = useParams()
  const { toggle, mine } = useOutletContext()
  const [params] = useSearchParams()
  const encounterId = params.get("consulta")
  if (encounterId && (mine || props.account.role === "admin")) {
    return <Navigate replace to={`/consultas/${id}/${encodeURIComponent(encounterId)}`}/>
  }
  const patient = props.patients.find(p => p.id === id)
  return <div className="w-full shrink-0">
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
  closeEncounter,
  archive,
  markDeceased,
  restoreDeceased,
}) {
  const [editing, edit] = useState(false)
  const [markingDeceased, setMarkingDeceased] = useState(false)
  const [appointment, schedule] = useState(null)
  const [notes, setNotes] = useState(p.notes || "")
  const [activeTab, setActiveTab] = useState("history")
  const actionsId = useId()
  const trigger = useRef(null)
  const panel = useRef(null)
  const [actionsOpen, setActionsOpen] = useState(false)
  useFloatingPicker(actionsOpen, trigger, panel, 244, 260)
  const [catalog, setCatalog] = useState(null)
  const [message, notify] = useState("")

  const isDeceased = Boolean(p.deceasedOn)
  const { visits, upcoming } = summary(p, items)
  const others = patients.filter(a => a.id !== p.id && a.ownerId === p.ownerId)
  const dirty = notes !== (p.notes || "")
  const SpeciesIcon = isCatSpecies(p.species) ? Cat : Dog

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
    ["Raza", p.breed || "Sin dato", ""],
    ["Color", p.color || "Sin dato", ""],
    [
      isDeceased ? "Edad al fallecer" : "Edad",
      ageLabel(p.birth, isDeceased ? p.deceasedOn : localDay()),
      p.birth ? shortDate(p.birth) : "",
    ],
    ...(isDeceased ? [["Fallecimiento", shortDate(p.deceasedOn), ""]] : []),
    ["Peso de ref.", p.weight ? Number(p.weight).toLocaleString("es-AR") + " kg" : "Sin dato", ""],
    ["Sexo", p.sex || "Sin dato", ""],
    ["Castración", p.neutered || "Sin dato", ""],
  ]

  return <>
    {/* Header tipo carnet del paciente */}
    <header className="mb-6 shrink-0 overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div className={"flex items-center gap-2 bg-gradient-to-r pl-4 pr-1 text-xs text-white sm:pl-6 sm:pr-3 " + (
        isDeceased ? "from-slate-600 to-slate-700" : "from-teal-700 to-teal-800"
      )}>
        <span className="inline-flex shrink-0 items-center gap-2 font-semibold uppercase tracking-wider">
          <IdCard size={15}/><span>Carnet<span className="hidden sm:inline"> del paciente</span></span>
        </span>
        <span className="mr-auto truncate rounded-full bg-white/15 px-2.5 py-0.5 font-mono font-semibold" title={p.record}>
          {p.record}
        </span>
        <div className="flex shrink-0 items-center" role="group" aria-label="Acciones del carnet">
          <button type="button" aria-label="Editar paciente" title="Editar paciente" onClick={() => edit(true)}
            className="grid size-11 place-items-center rounded-md hover:bg-white/15 focus-visible:outline-2 focus-visible:-outline-offset-4">
            <Pencil size={17} aria-hidden="true"/>
          </button>
          <button ref={trigger} type="button" aria-label="Más acciones" title="Más acciones" popoverTarget={actionsId}
            className="grid size-11 place-items-center rounded-md hover:bg-white/15 aria-expanded:bg-white/15 focus-visible:outline-2 focus-visible:-outline-offset-4"
            aria-expanded={actionsOpen}><Ellipsis size={20}/></button>
            <div ref={panel} id={actionsId} popover="auto" onToggle={e => setActionsOpen(e.newState === "open")}
              onClick={e => { if (e.target.closest("button")) panel.current.hidePopover() }}
              className="fixed inset-auto m-0 overflow-y-auto rounded-xl border bg-white p-1.5 text-sm text-slate-900 shadow-lg">
              {!isDeceased && markDeceased && (
                <button type="button" disabled={saving} className="flex w-full items-center gap-2 rounded-md p-2.5 hover:bg-slate-50 text-slate-700"
                  onClick={() => setMarkingDeceased(true)}>
                  <IdCard size={15}/>Registrar fallecimiento
                </button>
              )}
              {isDeceased && restoreDeceased && (
                <button type="button" disabled={saving} className="flex w-full items-center gap-2 rounded-md p-2.5 hover:bg-slate-50 text-slate-700" onClick={() => {
                  if (window.confirm(`¿Deshacer el registro de fallecimiento de ${p.pet} y devolverlo a pacientes activos?`)) {
                    run(async () => {
                      await restoreDeceased()
                      notify("Registro de fallecimiento deshecho. El paciente volvió a figurar activo.")
                    })
                  }
                }}>
                  <RotateCcw size={14}/>Deshacer fallecimiento
                </button>
              )}
              {!isDeceased && archive && (
                <button type="button" disabled={saving} className="flex w-full items-center gap-2 rounded-md p-2.5 hover:bg-slate-50 text-red-700" onClick={() => {
                  if (window.confirm("¿Archivar a " + p.pet + "? La ficha dejará de aparecer en Pacientes. Se conservará el cliente.")) run(archive)
                }}><Archive size={15}/>Archivar paciente</button>
              )}
            </div>
        </div>
      </div>

      <div className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className={"relative grid size-12 sm:size-16 shrink-0 place-items-center rounded-2xl border " + (
            isDeceased ? "border-slate-200 bg-slate-100 text-slate-600" : "border-teal-100 bg-teal-50 text-teal-800"
          )}>
            <SpeciesIcon size={30}/>
          </div>
          <div className="min-w-0 flex-1 basis-40">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="min-w-0 wrap-anywhere text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                {p.pet}
              </h1>
              {isDeceased && (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                  Fallecido · {shortDate(p.deceasedOn)}
                </span>
              )}
              {p.alert && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">
                  <TriangleAlert size={14}/>{p.alert}
                </span>
              )}
            </div>
            <p className="mt-0.5 wrap-anywhere text-sm text-slate-600">
              {p.species}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:flex-1 max-sm:[&>button]:px-2! max-sm:[&>button]:text-xs! max-sm:[&>button]:gap-1! max-sm:[&>button]:min-h-11">
            {!isDeceased && mine && save && (
              <button type="button" disabled={!vets.length || !rooms.length} className="primary disabled:opacity-50"
                onClick={() => schedule({ _overbooking: true })}>
                <Zap size={16}/>Sobreturno
              </button>
            )}
            {!isDeceased && !mine && save && (
              <button type="button" disabled={!vets.length} className="primary disabled:opacity-50"
                onClick={() => schedule({})}>
                <Plus size={16}/>Agendar turno
              </button>
            )}
            {!isDeceased && ["admin", "receptionist"].includes(account.role) && (
              <button type="button" className="secondary" disabled={saving} onClick={() => run(async () => {
                const catalog = await api("items")
                setCatalog(catalog)
              })}>
                <ReceiptText size={16}/>Nueva comanda
              </button>
            )}
          </div>
        </div>

        {isDeceased && (
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
            Paciente fallecido el <strong>{shortDate(p.deceasedOn)}</strong>. Su historia clínica y carnet de vacunas siguen disponibles para consulta; los turnos nuevos y recordatorios quedan bloqueados.
          </p>
        )}
        {failure && <p role="alert" className="mt-3 text-sm text-red-700">{failure}</p>}
        {message && <p role="status" className="mt-3 rounded-lg bg-teal-50 px-3.5 py-2 text-xs font-medium text-teal-900">{message}</p>}

        <dl className="mt-5 grid grid-cols-2 sm:grid-cols-[1.4fr_1fr_1fr] xl:grid-cols-[1.5fr_repeat(5,minmax(0,1fr))] gap-2 border-t pt-4 text-sm">
          {carnetFields.map(([label, value, sub]) => (
            <div key={label} className="min-w-0 wrap-anywhere rounded-lg bg-slate-50 px-3 py-2 max-sm:last:odd:col-span-2">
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

    {catalog && <CounterSaleModal patient={p} items={catalog}
      lockedClient={{ id: p.ownerId, full_name: p.owner, phone: p.phone, document: p.ownerDocument }}
      close={() => setCatalog(null)}
      onSubmit={async body => {
        const order = await api("orders", body)
        notify(<>Comanda abierta para {p.pet}. <Link className="font-medium underline"
          to={"/caja?vista=open&comanda=" + order.id}>Ver comanda</Link></>)
      }}/>}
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
            vets={vets}
            rooms={rooms}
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

      </aside>
    </div>

    {editing && (
      <PatientForm owners={owners} patient={p} close={() => edit(false)}
        submit={async values => { await update(values); edit(false) }}/>
    )}
    {markingDeceased && (
      <DeceasedDialog
        pet={p}
        close={() => setMarkingDeceased(false)}
        submit={async deceasedOn => {
          const info = await markDeceased(deceasedOn)
          const extra = info.cancelledAppointments
            ? ` Se cancelaron ${info.cancelledAppointments} ${info.cancelledAppointments === 1 ? "turno futuro" : "turnos futuros"} y sus recordatorios.`
            : ""
          notify(`Fallecimiento registrado (${shortDate(deceasedOn)}).${extra}`)
        }}
      />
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
