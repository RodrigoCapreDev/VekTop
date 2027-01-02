import React from "react"
import FilterMenu from "./FilterMenu"
import { toggleValue } from "../data/filterSelection"

export default function ProfessionalFilter({ label, all, vets, value, onChange, className = "" }) {
  const selected = vets.filter(v => value.includes(v.id))
  const text = selected.length > 1 ? selected.length + " profesionales" : selected[0]?.full_name || all
  return <div className={"min-w-0 max-w-full " + className}>
    <FilterMenu title={label} label={<span className="max-w-56 truncate">{text}</span>} active={!!value.length}>
      {close => <div className="p-2">
        {vets.map(v => <label key={v.id} className="flex cursor-pointer items-center gap-2 rounded-md p-2 hover:bg-slate-50 has-checked:bg-teal-50">
          <input type="checkbox" className="size-4 shrink-0 accent-teal-700" checked={value.includes(v.id)}
            onChange={() => onChange(toggleValue(value, v.id))}/>
          <span>{v.full_name}{v.specialty && <small className="block text-slate-600">{v.specialty}</small>}</span>
        </label>)}
        <div className="sticky bottom-0 flex items-center justify-between border-t bg-white p-2">
          <button type="button" disabled={!value.length} className="text-teal-800 disabled:text-slate-400" onClick={() => onChange([])}>Limpiar filtros</button>
          <button type="button" className="primary" onClick={close}>Listo</button>
        </div>
      </div>}
    </FilterMenu>
  </div>
}
