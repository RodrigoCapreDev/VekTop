import React, { useEffect, useRef, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import { ArrowLeft, ArrowRight, Check, PawPrint, UserRound } from "lucide-react"
import { PetFields, ClientFields } from "../components/PatientForm"
import SearchPicker from "../components/SearchPicker"

const steps = ["Paciente", "Cliente", "Revisión"]

export default function NewPatientPage({ owners, update }) {
  const [params] = useSearchParams()
  const origin = owners.find(o => o.id === params.get("cliente"))
  const [ownerId, setOwnerId] = useState(origin?.id || "")
  const [createClient, setCreateClient] = useState(!owners.length)
  const [step, setStep] = useState(0)
  const [data, setData] = useState({})
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const heading = useRef(null)
  const navigate = useNavigate()
  const owner = owners.find(o => o.id === ownerId)
  const back = origin ? "/clientes/" + origin.id : "/pacientes"
  useEffect(() => {
    heading.current.focus()
    heading.current.scrollIntoView({ block: "nearest" })
    setError("")
  }, [step])

  async function advance(event) {
    event.preventDefault()
    if (busy) return
    if (step === 1 && !createClient && !owner) {
      setError("Elegí un cliente o seleccioná Crear cliente.")
      return
    }
    if (step < 2) {
      const values = Object.fromEntries(new FormData(event.currentTarget))
      setData(previous => ({ ...previous, ...values }))
      setStep(step + 1)
      return
    }
    setBusy(true)
    try {
      const saved = await update({ ...data, ownerId: createClient ? "" : ownerId })
      navigate("/pacientes/" + saved.id, { replace: true })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return <div className="mx-auto w-full max-w-3xl pb-8 text-sm">
    <Link to={back} className="inline-flex items-center gap-2 text-slate-600 hover:text-teal-800"><ArrowLeft size={16}/>Volver a {origin ? origin.full_name : "Pacientes"}</Link>
    <h1 className="mt-5 text-2xl font-semibold tracking-tight">Nuevo paciente</h1>
    <ol className="my-6 flex items-center justify-between gap-2">
      {steps.map((title,i) => <li key={title} aria-current={step === i ? "step" : undefined}
        className={"flex items-center gap-2 text-xs font-medium sm:text-sm " + (step >= i ? "text-teal-800" : "text-slate-500")}>
        <span className={"grid size-7 place-items-center rounded-full " + (step === i ? "bg-teal-700 text-white" : step > i ? "bg-teal-50" : "bg-slate-100")}>
          {step > i ? <Check size={15}/> : i + 1}
        </span>{title}
      </li>)}
    </ol>
    <form className="patient-steps panel space-y-5" onSubmit={advance}>
      <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none">
        {["Datos de la mascota", "Cliente responsable", "Revisá los datos"][step]}
      </h2>
      <fieldset hidden={step !== 0} disabled={step !== 0} className="space-y-4">
        <PetFields/>
      </fieldset>
      <fieldset hidden={step !== 1} disabled={step !== 1} className="space-y-4">
        {!origin && !!owners.length && <div className="flex rounded-xl bg-slate-100 p-1">
          {["Buscar cliente", "Crear cliente"].map((t,i) => <button type="button" key={t}
            aria-pressed={createClient === !!i} onClick={() => { setCreateClient(!!i); setError("") }}
            className="flex-1 rounded-lg p-2 font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm">{t}</button>)}
        </div>}
        {origin ? <p>{origin.full_name} · {origin.phone}</p> : <>
          {!createClient && <SearchPicker label="Cliente" placeholder="Nombre, teléfono o documento" value={ownerId}
            onChange={id => { setOwnerId(id); setError("") }}
            options={owners.map(o => ({ id: o.id, title: o.full_name, detail: [o.phone,o.document].filter(Boolean).join(" · ") }))}/>}
          <fieldset hidden={!createClient} disabled={!createClient} className="space-y-4"><ClientFields/></fieldset>
        </>}
      </fieldset>
      {step === 2 && <div className="grid gap-4 sm:grid-cols-2">
        {[
          [PawPrint, data.pet, [data.species, data.breed, data.sex, data.birth?.split("-").reverse().join("/"), data.weight && data.weight + " kg", data.neutered && "Castración: " + data.neutered, data.alert && "Alerta: " + data.alert]],
          [UserRound, createClient ? data.owner : owner?.full_name, createClient ? [data.phone,data.document,data.email] : [owner?.phone,owner?.document,owner?.email]],
        ].map(([Icon,title,lines], i) => <section key={i} className="min-w-0 space-y-2 break-words rounded-xl border bg-slate-50 p-4">
          <div className="flex items-center justify-between text-teal-800"><Icon size={20}/><button type="button" disabled={busy} onClick={() => setStep(i)}>Editar</button></div>
          <h3 className="font-semibold">{title}</h3>
          {lines.filter(Boolean).map((line,n) => <p key={n} className="text-slate-600">{line}</p>)}
        </section>)}
      </div>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="flex items-center justify-between gap-2 border-t pt-5">
        {step ? <button type="button" className="secondary" disabled={busy} onClick={() => setStep(step - 1)}>Atrás</button> : <Link to={back} className="secondary">Cancelar</Link>}
        <button className="primary" disabled={busy}>{step < 2 ? <>Continuar <ArrowRight size={16}/></> : busy ? "Guardando…" : "Guardar paciente"}</button>
      </div>
    </form>
  </div>
}
