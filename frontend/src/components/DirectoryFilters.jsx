import React from "react"
import { toggleValue } from "../data/filterSelection"
import { Search } from "lucide-react"
import FilterMenu from "./FilterMenu"

export default function DirectoryFilters({ groups, filters, onChange, search, onSearchChange, label, placeholder, children }) {
  const selected = groups.flatMap(([key, title, options]) =>
    [filters[key]].flat().filter(Boolean).map(value => title + " · " + options[value]))
  function select(key, value, single) {
    const next = { ...filters }
    const selection = single
      ? (filters[key] === value ? "" : value)
      : toggleValue(filters[key] || [], value)
    if (selection.length) next[key] = selection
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
        title={selected.join(", ") || "Filtros"}
        label={<>Filtros{!!selected.length && <span className="rounded-full bg-teal-700 px-1.5 text-xs leading-5 text-white">{selected.length}</span>}</>}>
        {close => <div className="grid gap-3 p-4">
          {groups.map(([key, title, options, mode]) => {
            const single = mode === "single"
            const values = filters[key]
            return <fieldset key={key} className="min-w-0">
              <legend className="mb-1 text-xs font-semibold text-slate-600">
                {title}{!values?.length && " · " + options[""]}
              </legend>
              <div className="grid grid-cols-2 gap-1">
                {Object.keys(options).filter(Boolean).map(value => {
                  const checked = single ? values === value : !!values?.includes(value)
                  return <label key={value} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50 has-checked:bg-teal-50 has-checked:text-teal-900">
                    <input type="checkbox" className="size-4 shrink-0 accent-teal-700" checked={checked}
                      onChange={() => select(key, value, single)}/>
                    {options[value]}
                  </label>
                })}
              </div>
            </fieldset>
          })}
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
