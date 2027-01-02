import React, { useId, useState } from "react"
import { Filter, Search, X } from "lucide-react"

export default function DirectoryFilters({ groups, filters, onChange, search, onSearchChange, label, placeholder, children }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const selected = groups.filter(([key]) => filters[key])
  function select(key, value) {
    const next = { ...filters }
    if (value) next[key] = value
    else delete next[key]
    onChange(next)
  }

  return <div className="my-4 space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative w-full sm:min-w-60 sm:max-w-lg sm:flex-1">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
        <input className="field mt-0 pl-9" type="search" aria-label={label} placeholder={placeholder}
          value={search} onChange={e => onSearchChange(e.target.value)}/>
      </label>
      <button type="button" className="secondary text-slate-700 hover:border-teal-500 aria-expanded:border-teal-600 aria-expanded:bg-teal-50 aria-expanded:text-teal-900"
        aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Filter size={17} className="text-teal-700"/>Filtros
        {!!selected.length && <span className="rounded-full bg-teal-700 px-1.5 text-xs leading-5 text-white">{selected.length}</span>}
      </button>
      {children}
    </div>
    <div id={id} hidden={!open}>
      <div className="flex flex-wrap items-end gap-3 border-t pt-3">
        {groups.map(([key, title, options]) => <label key={key}
          className="min-w-36 flex-1 text-sm font-medium text-slate-700 sm:max-w-56">
          {title}
          <select className={"field font-normal " + (filters[key] ? "border-teal-500 text-teal-900" : "")}
            value={filters[key] || ""} onChange={event => select(key, event.target.value)}>
            <option value="">{options[""]}</option>
            {Object.keys(options).filter(Boolean).map(value =>
              <option key={value} value={value}>{options[value]}</option>
            )}
          </select>
        </label>)}
        {!!selected.length && <button type="button" onClick={() => onChange({})}
          className="py-2.5 text-sm font-medium text-teal-800 hover:underline">Limpiar filtros</button>}
      </div>
    </div>
    {!open && !!selected.length && <div className="flex flex-wrap items-center gap-2 text-xs">
      {selected.map(([key, title, options]) => <button key={key} type="button"
        aria-label={"Quitar " + title + " " + options[filters[key]]} onClick={() => select(key, "")}
        className="flex items-center gap-1 rounded-md border border-teal-100 bg-teal-50 px-3 py-1.5 font-medium text-teal-800 hover:bg-teal-100">
        <span className="text-slate-600">{title}</span> {options[filters[key]]}<X size={13}/>
      </button>)}
      <button type="button" onClick={() => onChange({})} className="p-1 font-medium text-teal-800 hover:underline">
        Limpiar filtros
      </button>
    </div>}
  </div>
}
