import React from "react"
import { Search } from "lucide-react"
import FilterMenu from "./FilterMenu"

export default function DirectoryFilters({ groups, filters, onChange, search, onSearchChange, label, placeholder, children }) {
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
      <FilterMenu active={selected.length > 0}
        title={selected.map(([key, title, options]) => title + " · " + options[filters[key]]).join(", ") || "Filtros"}
        label={<>Filtros{!!selected.length && <span className="rounded-full bg-teal-700 px-1.5 text-xs leading-5 text-white">{selected.length}</span>}</>}>
        {close => <div className="grid gap-3 p-4">
          {groups.map(([key, title, options]) => <label key={key}
            className="min-w-0 text-sm font-medium text-slate-700">
            {title}
            <select className={"field font-normal " + (filters[key] ? "border-teal-500 text-teal-900" : "")}
              value={filters[key] || ""} onChange={event => select(key, event.target.value)}>
              <option value="">{options[""]}</option>
              {Object.keys(options).filter(Boolean).map(value =>
                <option key={value} value={value}>{options[value]}</option>
              )}
            </select>
          </label>)}
          <div className="flex items-center justify-between border-t pt-3">
            <button type="button" disabled={!selected.length} onClick={() => onChange({})}
              className="font-medium text-teal-800 enabled:hover:underline disabled:text-slate-400">Limpiar filtros</button>
            <button type="button" className="primary" onClick={close}>Listo</button>
          </div>
        </div>}
      </FilterMenu>
      {children}
    </div>
  </div>
}
