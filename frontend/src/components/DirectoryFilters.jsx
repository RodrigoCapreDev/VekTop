import React, { useId, useState } from "react"
import { Search, SlidersHorizontal, X } from "lucide-react"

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
      <button type="button" className="secondary aria-expanded:bg-teal-50 aria-expanded:text-teal-800"
        aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)}>
        <SlidersHorizontal size={16}/>Filtros
        {!!selected.length && <span className="rounded-full bg-teal-700 px-1.5 text-xs leading-5 text-white">{selected.length}</span>}
      </button>
      {children}
    </div>
    <div id={id} hidden={!open}>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-xl bg-slate-50 p-3">
        {groups.map(([key, title, options]) => <fieldset key={key}>
          <legend className="mb-1.5 text-xs font-medium text-slate-600">{title}</legend>
          <div className="flex flex-wrap gap-1">
            {["", ...Object.keys(options).filter(Boolean)].map(value => <button key={value} type="button"
              aria-pressed={(filters[key] || "") === value} onClick={() => select(key, value)}
              className="rounded-md border bg-white px-2.5 py-1.5 text-sm text-slate-700 hover:border-teal-400 aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:text-teal-900">
              {options[value]}
            </button>)}
          </div>
        </fieldset>)}
      </div>
    </div>
    {!!selected.length && <div className="flex flex-wrap items-center gap-2 text-xs">
      {!open && selected.map(([key, title, options]) => <button key={key} type="button"
        aria-label={"Quitar " + title + " " + options[filters[key]]} onClick={() => select(key, "")}
        className="flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1.5 font-medium text-teal-800 hover:bg-teal-100">
        {options[filters[key]]}<X size={13}/>
      </button>)}
      <button type="button" onClick={() => onChange({})} className="p-1 font-medium text-teal-800 hover:underline">
        Limpiar filtros
      </button>
    </div>}
  </div>
}
