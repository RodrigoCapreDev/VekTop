import React from "react"
import { StickyNote } from "lucide-react"
import { states } from "../../data/mockData"

export default function AppointmentCard({ item, compact, onSelect }) {
  const [label, border, badge] = states[item.status]
  const Tag = onSelect ? "button" : "div"
  return (
    <Tag onClick={onSelect} className={`block w-full min-w-0 rounded-md border border-l-4 bg-white p-2.5 text-left text-xs ${border} ${onSelect ? "transition hover:border-t-teal-300 hover:bg-teal-50/40 hover:shadow-sm" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-medium tabular-nums">{item.start}{!compact && "–" + item.end}</span>
        <span className={`rounded-full px-2 py-0.5 font-medium ${badge}`}>{label}</span>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <strong className="truncate text-sm">{item.pet}</strong>
        <span className="rounded bg-slate-100 px-1 text-slate-600">{item.species}</span>
        {onSelect && item.notes?.trim() && <StickyNote size={15} aria-label="Tiene notas internas" className="ml-auto shrink-0 text-teal-700"/>}
      </div>
      {!compact && <div className="mt-1 truncate text-slate-600">Cliente: {item.owner}</div>}
      <div className="mt-1 truncate text-slate-600">{item.reason}</div>
      {onSelect && <div className="mt-2 flex items-center justify-between gap-2 border-t pt-1.5 text-[11px] text-slate-500">
        <span className="truncate">{item.room}</span>
        {(item.surgeryId || item.roomKind === "surgery") && (
          <span className="shrink-0 rounded bg-teal-50 px-1.5 py-0.5 font-medium text-teal-800">Quirófano</span>
        )}
      </div>}
    </Tag>
  )
}
