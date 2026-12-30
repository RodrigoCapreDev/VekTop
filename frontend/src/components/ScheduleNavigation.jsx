import DateTimeField from "./DateTimeField"
import React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { shift } from "../data/mockData"

export default function ScheduleNavigation({ day, setDay, week, setWeek }) {
  return (
    <>
      <DateTimeField compact type="date" value={day} onChange={e => setDay(e.target.value)}/>
      {[-1, 1].map(n => (
        <button key={n} type="button" aria-label={n < 0 ? "Anterior" : "Siguiente"} className="secondary"
          onClick={() => setDay(shift(day, n * (week ? 7 : 1)))}>
          {n < 0 ? <ChevronLeft size={16}/> : <ChevronRight size={16}/>}
        </button>
      ))}
      <div className="flex rounded-md bg-slate-100 p-1">
        {["Día", "Semana"].map((title, i) => (
          <button key={title} type="button" aria-pressed={week === !!i}
            className="rounded px-3 py-1 text-sm aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
            onClick={() => setWeek(!!i)}>{title}</button>
        ))}
      </div>
    </>
  )
}
