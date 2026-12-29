import React, { useState } from "react"
import { useOutletContext } from "react-router-dom"
import { Plus, Trash2, Check, Clock3 } from "lucide-react"
import { vets, localDay } from "../data/mockData"
import { weekdayOf, weekdays, rooms, validateShifts } from "../data/shifts"

export default function ShiftsPage({ shifts, items, save }) {
  const { toggle } = useOutletContext()
  const [weekday, select] = useState(() => weekdayOf(localDay()))
  const [draft, setDraft] = useState(null)
  const [saved, setSaved] = useState(false)
  const rows = draft ?? shifts
  const error = validateShifts(rows, items)
  const current = rows.filter(r => r.weekday === weekday)

  function change(next) {
    setSaved(false)
    setDraft(next)
  }

  function field(row, key) {
    return {
      value: row[key],
      onChange: e => change(rows.map(r => r === row
        ? { ...r, [key]: key === "vet" ? +e.target.value : e.target.value } : r)),
    }
  }

  function add(room, slots) {
    const last = slots.at(-1)
    const start = last && last.end < "19:00" ? last.end : "08:00"
    const end = start < "13:00" ? "13:00" : "19:00"
    const available = vets.map((_,i) => i).filter(i => !current.some(r =>
      r.vet === i && r.start < end && start < r.end))
    const vet = available.find(i => i !== last?.vet) ?? available[0] ?? 0
    change([...rows, { weekday, vet, room, start, end }])
  }

  return <div className="mx-auto w-full max-w-6xl space-y-5 text-sm">
    <header className="flex items-center gap-3">
      {toggle}<h1 className="text-2xl font-semibold tracking-tight">Horarios y consultorios</h1>
    </header>
    <p className="text-slate-600">Los horarios se repiten cada semana. Podés asignar varias franjas al mismo profesional o consultorio.</p>
    <div className="flex flex-wrap gap-1 rounded-lg bg-slate-50 p-1">
      {weekdays.map((name,i) => <button key={name} aria-pressed={weekday === i} onClick={() => select(i)}
        className="flex-1 rounded-md px-3 py-2 font-medium text-slate-600 aria-pressed:bg-teal-700 aria-pressed:text-white">
        {name}
      </button>)}
    </div>
    {rooms.map(room => {
      const slots = current.filter(r => r.room === room).sort((a,b) => a.start.localeCompare(b.start))
      return <section key={room} aria-label={room} className="overflow-hidden rounded-lg border">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-slate-50 px-4 py-3">
          <h2 className="font-semibold">{room}</h2>
          <button className="secondary" onClick={() => add(room, slots)}><Plus size={16}/>Agregar franja</button>
        </header>
        {!slots.length && <p className="p-5 text-slate-600">Sin atención este día.</p>}
        <div className="grid gap-px bg-slate-200 xl:grid-cols-2 [&>div:last-child:nth-child(odd)]:col-span-full">
          {slots.map((r,i) => <div key={weekday + "-" + i} className="grid grid-cols-2 gap-3 bg-white p-4">
            <div className="col-span-2 flex items-center justify-between">
              <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
                {r.start < "13:00" ? "Mañana" : "Tarde"} · {r.start}–{r.end}
              </span>
              <button aria-label={"Eliminar franja de " + room + " a las " + r.start}
                className="rounded p-2 text-slate-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => change(rows.filter(a => a !== r))}><Trash2 size={16}/></button>
            </div>
            <label className="col-span-2">Profesional
              <select className="field" {...field(r,"vet")}>
                {vets.map((v,j) => <option key={j} value={j}>{v.name}</option>)}
              </select>
            </label>
            <label>Desde<input className="field" type="time" {...field(r,"start")}/></label>
            <label>Hasta<input className="field" type="time" {...field(r,"end")}/></label>
          </div>)}
        </div>
      </section>
    })}
    <div className="flex gap-2 rounded-lg bg-teal-50 p-4 text-teal-900">
      <Clock3 size={18} className="shrink-0"/>Para compartir una sala, asigná un profesional de 08:00 a 13:00 y otro de 13:00 a 18:00. Para un receso, dejá un intervalo libre.
    </div>
    <footer className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t bg-white py-3">
      <p role="status" className={"mr-auto " + (error ? "text-red-700" : "text-teal-800")}>
        {error || (draft ? "Cambios sin guardar" : saved ? "Horarios guardados" : "")}
      </p>
      {draft && <button className="secondary" onClick={() => setDraft(null)}>Descartar</button>}
      <button disabled={!draft || !!error} className="primary disabled:opacity-50"
        onClick={() => { save(rows); setDraft(null); setSaved(true) }}><Check size={16}/>Guardar semana</button>
    </footer>
  </div>
}
