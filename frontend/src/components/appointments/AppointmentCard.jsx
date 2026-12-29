import React from "react"
import { states } from "../../data/mockData"

export default function AppointmentCard({ item, compact, onSelect }) {
  const [label, border, badge] = states[item.status]
  const Tag = onSelect ? "button" : "div"
  return (
    <Tag onClick={onSelect} className={`block w-full min-w-0 rounded-md border border-l-4 bg-white p-2.5 text-left text-xs ${border} ${onSelect ? "hover:bg-teal-50" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-medium tabular-nums">{item.start}{!compact && "–" + item.end}</span>
        <span className={`rounded-full px-2 py-0.5 font-medium ${badge}`}>{label}</span>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <strong className="truncate text-sm">{item.pet}</strong>
        <span className="rounded bg-slate-100 px-1 text-slate-600">{item.species}</span>
      </div>
      {!compact && <div className="mt-1 truncate text-slate-600">Tutor: {item.owner}</div>}
      <div className="mt-1 truncate text-slate-600">{item.reason}</div>
    </Tag>
  )
}
