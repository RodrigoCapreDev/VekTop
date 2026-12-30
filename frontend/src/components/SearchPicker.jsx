import React, { useEffect, useId, useRef, useState } from "react"
import { Check, Search, X } from "lucide-react"

const normalize = text => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\s()+.-]/g, "")

export default function SearchPicker({ options, value, onChange, label, placeholder, id, name }) {
  const list = useId()
  const input = useRef(null)
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const selected = options.find(o => o.id === value)
  const matches = options.filter(o => normalize([o.title, o.detail, o.keywords].join(" ")).includes(normalize(query)))
  const active = Math.min(index, matches.length - 1)

  useEffect(() => {
    if (open) document.getElementById(list + active)?.scrollIntoView({ block: "nearest" })
  }, [active, open, list])

  function choose(option) {
    setQuery("")
    setOpen(false)
    setIndex(0)
    onChange(option.id)
  }

  function keys(e) {
    if (e.key === "Escape" && open) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      setQuery("")
    } else if (["ArrowDown","ArrowUp"].includes(e.key)) {
      e.preventDefault()
      setOpen(true)
      setIndex(Math.max(0, open ? Math.min(active + (e.key === "ArrowDown" ? 1 : -1), matches.length - 1) : 0))
    } else if (e.key === "Enter" && (open || !selected)) {
      e.preventDefault()
      if (matches[active]) choose(matches[active])
    }
  }

  return <div className="min-w-0">
    {name && <input type="hidden" name={name} value={selected?.id || ""}/>}
    <div className="relative">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
      <input id={id} ref={input} role="combobox" aria-label={label} autoComplete="off"
        aria-expanded={open} aria-controls={list} aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? list + active : undefined}
        className="field truncate pl-9 pr-9" placeholder={placeholder}
        value={open ? query : selected?.title || ""}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onBlur={() => { setOpen(false); setQuery("") }}
        onKeyDown={keys} onChange={e => { setOpen(true); setIndex(0); setQuery(e.target.value) }}/>
      {selected && <button type="button" aria-label={"Quitar " + label} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-100"
        onClick={() => { onChange(""); input.current.focus() }}><X size={16}/></button>}
    </div>
    <div id={list} role="listbox" aria-label={label} hidden={!open}
      className="mt-1 max-h-44 overflow-y-auto overscroll-contain rounded-xl border bg-white p-1 shadow-sm">
      {open && matches.map((o,i) => <div id={list + i} role="option" aria-selected={o.id === value} key={o.id}
        onMouseDown={e => e.preventDefault()} onClick={() => choose(o)}
        className={"flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-100 " + (active === i ? "bg-teal-50 text-teal-900" : "")}>
        <div className="min-w-0 break-words"><strong className="font-medium">{o.title}</strong>
          {o.detail && <p className="text-xs text-slate-600">{o.detail}</p>}</div>
        {value === o.id && <Check size={16}/>}
      </div>)}
      {!matches.length && <p className="p-3 text-sm text-slate-600">Sin coincidencias. Probá con otro dato.</p>}
    </div>
    {!open && selected?.detail && <p className="mt-1.5 break-words text-xs text-slate-600">{selected.detail}</p>}
  </div>
}
