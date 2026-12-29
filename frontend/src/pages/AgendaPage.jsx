import React, { useContext, useState } from "react"
import { useOutletContext } from "react-router-dom"
import { ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { formatDay, localDay, shift, vets } from "../data/mockData"
import { ShiftContext } from "../data/ShiftContext"
import { shiftsOn, overlaps } from "../data/shifts"
import AppointmentCard from "../components/appointments/AppointmentCard"
import AppointmentDrawer from "../components/appointments/AppointmentDrawer"

export default function AgendaPage({ items, save, patients }) {
  const shifts = useContext(ShiftContext)
  const { mine, vet, toggle } = useOutletContext()
  const [filter, setFilter] = useState(-1)
  const [day, setDay] = useState(localDay)
  const [week, setWeek] = useState(false)
  const [editing, edit] = useState(null)
  const id = mine ? vet : filter
  const staff = vets.map((_, i) => i).filter(i => id < 0 || id === i)
  const days = Array.from({ length: week ? 7 : 1 }, (_, i) => shift(day, i))
  const list = items.filter(a => days.includes(a.day) && staff.includes(a.vet))
    .sort((a,b) => a.start.localeCompare(b.start))
  const columns = week ? days.map(date => ({
    title: formatDay(date, true), slots: staff.flatMap(i => shiftsOn(shifts,date,i)), data: list.filter(a => a.day === date),
  })) : staff.map(i => ({
    title: vets[i].name, slots: shiftsOn(shifts,day,i), data: list.filter(a => a.vet === i),
  }))
  const ranges = columns.flatMap(c => [...c.slots, ...c.data])
  const firstHour = Math.min(8, ...ranges.map(r => +r.start.slice(0,2)))
  const finalHour = Math.max(19, ...ranges.map(r => +r.end.slice(0,2) + (r.end.endsWith(":00") ? 0 : 1)))
  const metrics = [["", week ? "Turnos de la semana" : day === localDay() ? "Turnos hoy" : "Turnos del día", "bg-teal-700"],
    ["confirmed", "Confirmados", "bg-emerald-500"], ["waiting", "En espera", "bg-sky-500"], ["pending", "Sin confirmar", "bg-amber-400"]]

  return <>
    <div className="flex flex-wrap items-center gap-3">
      {toggle}
      <h1 className="text-2xl font-semibold tracking-tight">{mine ? "Mis turnos" : "Agenda"}</h1>
      <span className="text-sm text-slate-600 first-letter:uppercase">{formatDay(day)}{week && " – " + formatDay(days[6], true)}</span>
      {!mine && <button className="primary ml-auto" onClick={() => edit({})}><Plus size={16}/>Nuevo turno</button>}
    </div>
    <div className="my-4 flex flex-wrap items-center gap-2">
      <button className="secondary" onClick={() => setDay(localDay())}>Hoy</button>
      {[-1, 1].map(n => <button key={n} aria-label={n < 0 ? "Anterior" : "Siguiente"} className="secondary"
        onClick={() => setDay(shift(day, n * days.length))}>{n < 0 ? <ChevronLeft size={16}/> : <ChevronRight size={16}/>}</button>)}
      <div className="flex rounded-md bg-slate-100 p-1">
        {["Día","Semana"].map((title, i) => <button key={title} aria-pressed={week === !!i}
          className="rounded px-3 py-1 text-sm aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
          onClick={() => setWeek(!!i)}>{title}</button>)}
      </div>
      {mine ? <span className="text-sm font-medium text-teal-800 sm:ml-auto">{vets[vet].name}</span> : <select aria-label="Filtrar por veterinario" value={id} className="field sm:ml-auto sm:w-auto"
        onChange={e => setFilter(Number(e.target.value))}>
        <option value={-1}>Todos los profesionales ({vets.length})</option>
        {vets.map((v, i) => <option key={i} value={i}>{v.name}</option>)}
      </select>}
    </div>
    <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
      {metrics.map(([key, title, color]) => <div key={title} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs text-slate-600">
        <span className={"size-2 rounded-full " + color}/>{title}
        <strong className="ml-auto text-lg text-slate-900">{list.filter(a => !key || a.status === key).length}</strong>
      </div>)}
    </div>
    <div className="min-h-80 flex-1 overflow-auto rounded-lg border" tabIndex={0} aria-label="Grilla de turnos">
      <div className="grid" style={{gridTemplateColumns: "60px repeat(" + columns.length + ", minmax(218px, 1fr))"}}>
        <div className="sticky left-0 top-0 z-20 grid place-items-center border-b bg-slate-50 text-xs text-slate-600">GMT-3</div>
        {columns.map(c => <div key={c.title} className="sticky top-0 z-10 border-b border-l bg-slate-50 p-3 text-sm font-semibold">
          <span className="float-right rounded-full bg-teal-50 px-2 text-xs text-teal-800">{c.data.length}</span>
          {c.title}
          {(!week || id >= 0) && c.slots.map(r => <p key={r.start} className="text-xs font-normal text-slate-600">
            {r.start}–{r.end} · {r.room}
          </p>)}
          {!c.slots.length && <p className="text-xs font-normal text-slate-600">Sin atención</p>}
        </div>)}
        {Array.from({length: finalHour-firstHour}, (_, i) => String(i+firstHour).padStart(2,"0")).map(hour => (
          <React.Fragment key={hour}>
            <div className="sticky left-0 z-[1] border-b bg-white p-2 text-xs tabular-nums text-slate-600">{hour}:00</div>
            {columns.map(c => <div key={c.title} className="min-h-24 space-y-2 border-b border-l p-2">
              {!c.slots.some(r => overlaps(r,{start: hour+":00", end: String(+hour+1).padStart(2,"0")+":00"})) &&
                <p className="rounded bg-slate-50 p-3 text-center text-xs text-slate-500">Sin atención</p>}
              {c.data.filter(a => a.start.startsWith(hour)).map(a => <div key={a.id}>
                <p className="mb-1 text-xs text-slate-600">{week && vets[a.vet].name + " · "}{a.room}</p>
                <AppointmentCard item={a} onSelect={() => edit(a)} />
              </div>)}
            </div>)}
          </React.Fragment>
        ))}
      </div>
    </div>
    {editing && <AppointmentDrawer patients={patients} item={editing} items={items} day={day} vet={Math.max(0,id)}
      close={() => edit(null)} submit={a => {
        save(a)
        setDay(a.day)
        if (filter !== -1) setFilter(a.vet)
        edit(null)
      }}/>}
  </>
}
