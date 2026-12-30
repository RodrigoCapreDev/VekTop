import React, { useEffect, useRef, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, ArrowRight, Check, Pencil, UserRound } from "lucide-react"

export function ReviewCard({ icon: Icon, title, rows, edit }) {
  return <section className="min-w-0 rounded-xl border p-5">
    <div className="mb-4 flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 font-semibold"><Icon size={18} className="text-teal-700"/>{title}</h3>
      <button type="button" className="flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline"
        onClick={edit}><Pencil size={14}/>Editar</button>
    </div>
    <dl className="divide-y">
      {rows.map(([label,value]) => <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5">
        <dt className="text-slate-600">{label}</dt>
        <dd className="break-words font-medium">{value || "Sin dato"}</dd>
      </div>)}
    </dl>
  </section>
}

export function ClientReview({ client, edit }) {
  return <ReviewCard icon={UserRound} title="Cliente" edit={edit} rows={[
    ["Nombre", client.full_name], ["DNI / CUIT", client.document],
    ["Teléfono", client.phone], ["Correo electrónico", client.email],
  ]}/>
}

export default function RegistrationPage({ title, back, backLabel, steps, review, save, submitLabel, destination }) {
  const [step, setStep] = useState(0)
  const [data, setData] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const heading = useRef(null)
  const navigate = useNavigate()
  const stages = [...steps, { label: "Revisión", title: "Revisá los datos", hint: "Podés corregir cualquier dato antes de guardar." }]
  const last = step === steps.length

  useEffect(() => {
    heading.current.focus()
    heading.current.scrollIntoView({ block: "nearest" })
    setError("")
  }, [step])

  async function advance(event) {
    event.preventDefault()
    if (busy) return
    if (!last) {
      const message = stages[step].validate?.()
      if (message) return setError(message)
      const values = Object.fromEntries(new FormData(event.currentTarget))
      setData(previous => ({ ...previous, ...values }))
      setStep(step + 1)
      return
    }
    setBusy(true)
    try {
      const saved = await save(data)
      navigate(destination + saved.id, { replace: true })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return <div className="w-full min-w-0 pb-8 text-sm">
    <Link to={back} className="inline-flex items-center gap-2 text-slate-600 hover:text-teal-800">
      <ArrowLeft size={16}/>Volver a {backLabel}
    </Link>
    <h1 className="mb-6 mt-4 text-2xl font-semibold tracking-tight">{title}</h1>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(14rem,22%)_minmax(0,1fr)] xl:gap-7">
      <ol aria-label="Progreso del alta" className="flex justify-between gap-1 rounded-xl border bg-slate-50 p-3 sm:p-4 xl:flex-col xl:gap-3">
        {stages.map(({label}, i) => <li key={label} aria-current={step === i ? "step" : undefined}
          className={"flex items-center gap-1.5 rounded-lg text-xs font-medium sm:gap-3 sm:text-sm xl:p-3 " +
            (step === i ? "text-teal-800 xl:bg-white xl:shadow-sm" : "text-slate-600")}>
          <span className={"grid size-6 shrink-0 place-items-center rounded-full text-xs sm:size-8 " +
            (step === i ? "bg-teal-700 text-white" : step > i ? "bg-teal-100 text-teal-800" : "border bg-white")}>
            {step > i ? <Check size={16}/> : i + 1}
          </span>{label}
        </li>)}
      </ol>
      <form className="registration panel min-w-0 space-y-6" onSubmit={advance}
        onChange={() => setError("")}>
        <header className="border-b pb-5">
          <p className="mb-1 text-xs font-medium text-teal-700">Paso {step + 1} de {stages.length}</p>
          <h2 tabIndex={-1} ref={heading} className="text-xl font-semibold tracking-tight outline-none">{stages[step].title}</h2>
          <p className="mt-1 text-slate-600">{stages[step].hint}</p>
        </header>
        {steps.map(({label,fields}, i) => <fieldset key={label} hidden={step !== i} disabled={step !== i}
          className="min-w-0 space-y-4">{fields}</fieldset>)}
        {last && <fieldset disabled={busy} className="min-w-0">{review(data, setStep)}</fieldset>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <footer className="flex items-center justify-between gap-2 border-t pt-5">
          {step ? <button type="button" className="secondary" disabled={busy} onClick={() => setStep(step - 1)}>Atrás</button>
            : <Link className="secondary" to={back}>Cancelar</Link>}
          <button type="submit" className="primary" disabled={busy}>
            {last ? busy ? "Guardando…" : submitLabel : <>Continuar <ArrowRight size={16}/></>}
          </button>
        </footer>
      </form>
    </div>
  </div>
}
