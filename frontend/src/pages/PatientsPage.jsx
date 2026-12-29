import React, { useState } from "react"
import { Link, useNavigate, useOutletContext } from "react-router-dom"
import { ArrowRight, Search, Plus, Cat, Dog } from "lucide-react"
import { states, localDay } from "../data/mockData"
import { newProfile, ageWeight, shortDate, summary } from "../data/patients"
import PatientForm from "../components/PatientForm"

const normalize = value => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[\s()+-]/g,"")

export default function PatientsPage({ patients, items, update }) {
  const { toggle } = useOutletContext()
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState("Todos")
  const [adding, setAdding] = useState(false)
  const navigate = useNavigate()
  const rows = patients.filter(p => (filter === "Todos" || filter === p.species + "s") &&
    [p.pet, p.owner, p.phone, p.record].some(value => normalize(value || "").includes(normalize(search))))

  function create(values) {
    const p = { ...newProfile({ ...values, patientId: crypto.randomUUID() }, patients), ...values }
    update(p)
    navigate("/pacientes/" + p.id)
  }

  return <>
    <div className="flex flex-wrap items-center gap-3">
      {toggle}<h1 className="text-2xl font-semibold tracking-tight">Pacientes</h1>
      <span className="text-sm text-slate-600">{patients.length} mascotas registradas</span>
    </div>
    <div className="my-5 flex flex-wrap items-center gap-3">
      <label className="relative w-full max-w-md">
        <Search size={16} className="absolute left-3 top-3 text-slate-500"/>
        <input className="field mt-0 pl-9" type="search" placeholder="Buscar por mascota, tutor o teléfono"
          aria-label="Buscar paciente" value={search} onChange={e => setSearch(e.target.value)}/>
      </label>
      <div className="flex rounded-md bg-slate-100 p-1">
        {["Todos","Perros","Gatos"].map(label => <button key={label} aria-pressed={filter === label}
          className="rounded px-3 py-1 text-sm aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
          onClick={() => setFilter(label)}>{label}</button>)}
      </div>
      <button className="primary md:ml-auto" onClick={() => setAdding(true)}><Plus size={16}/>Nuevo paciente</button>
    </div>
    <div className="rounded-lg border text-sm">
      <div className="hidden rounded-t-lg bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 xl:grid xl:grid-cols-[1.25fr_1fr_1.2fr_1fr_1.7fr_0.7fr]">
        {["Mascota","Edad / Peso","Tutor","Última visita","Próximo turno","Perfil"].map(s => <span key={s}>{s}</span>)}
      </div>
      {rows.map(p => {
        const { visits, upcoming: [next] } = summary(p, items)
        const Icon = p.species === "Gato" ? Cat : Dog
        return <article key={p.id} className="grid items-center gap-y-3 border-t p-4 hover:bg-slate-50 sm:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1.2fr_1fr_1.7fr_0.7fr]">
          <div className="flex min-w-0 items-center gap-2 pr-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-teal-50 text-teal-700"><Icon size={18}/></span>
            <div className="min-w-0"><h2 className="truncate font-semibold">{p.pet}</h2>
              <p className="truncate text-xs text-slate-600">{[p.species,p.breed].filter(Boolean).join(" · ")}</p></div>
          </div>
          <span>{ageWeight(p)}</span>
          <div className="truncate pr-2">{p.owner}<p className="text-xs text-slate-600">{p.phone || "Sin teléfono"}</p></div>
          <div><span className="text-slate-600 xl:hidden">Última visita: </span>{visits.length ? shortDate(visits[0].day) : "Sin visitas"}</div>
          <div className="flex flex-wrap items-center gap-1 text-xs">
            {next ? <><span>{next.day === localDay() ? "Hoy" : shortDate(next.day)} {next.start}</span>
              <span className={"rounded-full px-2 py-1 " + states[next.status][2]}>{states[next.status][0]}</span></> : "Sin turno próximo"}
          </div>
          <Link to={"/pacientes/" + p.id} className="flex items-center gap-1 font-medium text-teal-700">Ver perfil <ArrowRight size={15}/></Link>
        </article>
      })}
      {!rows.length && <p className="p-6 text-center text-slate-600">No encontramos pacientes con esos datos.</p>}
    </div>
    {adding && <PatientForm close={() => setAdding(false)} submit={create}/>}
  </>
}
