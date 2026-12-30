import React from "react"
import { StickyNote } from "lucide-react"
import { states } from "../../data/mockData"
import WaitTimer, { OverbookingBadge } from "./WaitTimer"

export default function AppointmentCard({ item, compact, dense, onSelect }) {
  const [label, border, badge] = states[item.status]
  if (dense) {
    const details = [item.owner, item.reason, item.room].filter(Boolean).join(" · ")
    return (
      <button type="button" onClick={onSelect} title={details}
        className={`grid w-full min-w-0 items-center gap-x-2 gap-y-0.5 rounded-md border border-l-[3px] bg-white px-2 py-1.5 text-left text-xs hover:bg-teal-50/50 ${border}`}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="font-medium tabular-nums">{item.start}–{item.end}</span>
          <span className="flex items-center gap-1">
            {item.status === "waiting" && item.waitingSince && (
              <WaitTimer since={item.waitingSince} compact/>
            )}
            <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-medium ${badge}`}>{label}</span>
          </span>
        </div>
        <span className="flex min-w-0 flex-wrap items-center gap-1">
          <strong className="truncate">{item.pet}</strong>
          {item.isOverbooking && <OverbookingBadge compact/>}
          {item.surgeryId || item.roomKind === "surgery"
            ? <span className="shrink-0 text-teal-800">Quirófano</span>
            : <span className="truncate text-slate-500">{item.species}</span>}
          {item.notes?.trim() && <StickyNote size={13} aria-label="Tiene notas internas" className="shrink-0 text-teal-700"/>}
        </span>
        <span className="truncate text-slate-600">{details}</span>
      </button>
    )
  }
  const Tag = onSelect ? "button" : "div"
  return (
    <Tag onClick={onSelect} className={`block w-full min-w-0 rounded-md border border-l-4 bg-white p-2.5 text-left text-xs ${border} ${onSelect ? "transition hover:border-t-teal-300 hover:bg-teal-50/40 hover:shadow-sm" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="font-medium tabular-nums">{item.start}{!compact && "–" + item.end}</span>
        <span className="flex flex-wrap items-center gap-1">
          {item.status === "waiting" && item.waitingSince && (
            <WaitTimer since={item.waitingSince} compact/>
          )}
          <span className={`rounded-full px-2 py-0.5 font-medium ${badge}`}>{label}</span>
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <strong className="truncate text-sm">{item.pet}</strong>
        <span className="rounded bg-slate-100 px-1 text-slate-600">{item.species}</span>
        {item.isOverbooking && <OverbookingBadge compact/>}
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
