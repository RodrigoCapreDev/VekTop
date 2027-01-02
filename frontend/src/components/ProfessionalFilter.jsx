import React from "react"
import { Filter } from "lucide-react"

export default function ProfessionalFilter({ label, all, vets, value, onChange, className = "" }) {
  return <label className={"relative min-w-0 max-w-full " + className}>
    <Filter size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-teal-700"/>
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}
      className={"field mt-0! max-w-full truncate pl-9! sm:w-auto sm:max-w-72 " + (value ? "border-teal-500 text-teal-900" : "")}>
      <option value="">{all}</option>
      {vets.map(v => (
        <option key={v.id} value={v.id}>
          {v.full_name}{v.specialty ? " · " + v.specialty : ""}
        </option>
      ))}
    </select>
  </label>
}
