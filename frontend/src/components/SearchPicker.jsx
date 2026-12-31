import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { Check, Search, X } from "lucide-react"

const normalize = text => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\s()+.-]/g, "")

export default function SearchPicker({ options, value, onChange, label, placeholder, id, name, requireQuery = false }) {
  const list = useId()
  const control = useRef(null)
  const input = useRef(null)
  const listbox = useRef(null)
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState(false)
  const [index, setIndex] = useState(0)
  const selected = options.find(o => o.id === value)
  const showSelected = Boolean(selected && !editing)
  const term = normalize(query)
  const open = editing && (!requireQuery || term.length > 0)
  const matches = open ? options.filter(o => normalize([o.title, o.detail, o.keywords].join(" ")).includes(term)) : []
  const active = Math.min(index, matches.length - 1)

  useEffect(() => {
    if (editing) input.current?.focus()
  }, [editing])

  useLayoutEffect(() => {
    const box = listbox.current
    if (!box) return undefined
    if (!open) {
      if (box.matches?.(":popover-open")) box.hidePopover()
      return undefined
    }
    if (box.showPopover && !box.matches(":popover-open")) {
      try { box.showPopover() } catch { /* fallback if popover unsupported */ }
    }
    function position() {
      const anchor = control.current
      if (!anchor || !box) return
      const rect = anchor.getBoundingClientRect()
      const maxH = 224
      const spaceBelow = window.innerHeight - rect.bottom - 12
      const spaceAbove = rect.top - 12
      const openUp = spaceBelow < 150 && spaceAbove > spaceBelow
      box.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)) + "px"
      box.style.width = Math.min(rect.width, window.innerWidth - 16) + "px"
      box.style.maxHeight = Math.max(110, Math.min(maxH, openUp ? spaceAbove : spaceBelow)) + "px"
      if (openUp) {
        box.style.top = ""
        box.style.bottom = (window.innerHeight - rect.top + 4) + "px"
      } else {
        box.style.bottom = ""
        box.style.top = (rect.bottom + 4) + "px"
      }
    }
    const observer = new ResizeObserver(position)
    observer.observe(box)
    position()
    window.addEventListener("resize", position)
    window.addEventListener("scroll", position, true)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", position)
      window.removeEventListener("scroll", position, true)
    }
  }, [open, matches.length])

  useEffect(() => {
    if (open) document.getElementById(list + active)?.scrollIntoView({ block: "nearest" })
  }, [active, open, list])

  function choose(option) {
    setQuery("")
    setEditing(false)
    setIndex(0)
    onChange(option.id)
  }

  function keys(e) {
    if (e.key === "Escape" && open) {
      e.preventDefault()
      e.stopPropagation()
      setEditing(false)
      setQuery("")
    } else if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault()
      setEditing(true)
      setIndex(Math.max(0, open ? Math.min(active + (e.key === "ArrowDown" ? 1 : -1), matches.length - 1) : 0))
    } else if (e.key === "Enter" && (open || !selected)) {
      e.preventDefault()
      if (matches[active]) choose(matches[active])
    }
  }

  return (
    <div className="relative min-w-0">
      {name && <input type="hidden" name={name} value={selected?.id || ""}/>}
      <div className="relative" ref={control}>
        {showSelected ? (
          <Check size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-teal-700"/>
        ) : (
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
        )}

        {showSelected ? (
          <button
            id={id}
            type="button"
            role="combobox"
            aria-label={label}
            aria-expanded={false}
            aria-controls={list}
            title={selected.detail ? `${selected.title} · ${selected.detail}` : selected.title}
            onClick={() => setEditing(true)}
            onKeyDown={e => {
              if (e.key === "Backspace" || e.key === "Delete") {
                e.preventDefault()
                onChange("")
                setEditing(true)
              } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                setQuery(e.key)
                setEditing(true)
              }
            }}
            className="field flex h-10 w-full cursor-text items-center gap-1.5 overflow-hidden pl-9 pr-9 text-left">
            <span className={(selected.detail ? "max-w-[70%] shrink-0 " : "min-w-0 ") + "truncate font-medium text-slate-900"}>
              {selected.title}
            </span>
            {selected.detail && (
              <span className="min-w-0 truncate text-xs text-slate-500">· {selected.detail}</span>
            )}
          </button>
        ) : (
          <input
            id={id}
            ref={input}
            role="combobox"
            aria-label={label}
            autoComplete="off"
            spellCheck={false}
            aria-expanded={open}
            aria-controls={list}
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? list + active : undefined}
            className="field h-10 truncate pl-9 pr-9"
            placeholder={placeholder}
            value={query}
            onFocus={() => setEditing(true)}
            onClick={() => setEditing(true)}
            onBlur={() => { setEditing(false); setQuery("") }}
            onKeyDown={keys}
            onChange={e => { setEditing(true); setIndex(0); setQuery(e.target.value) }}
          />
        )}

        {selected && (
          <button
            type="button"
            aria-label={"Quitar " + label}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-100"
            onClick={() => { onChange(""); setQuery(""); setEditing(true) }}>
            <X size={15}/>
          </button>
        )}
      </div>

      <div
        id={list}
        ref={listbox}
        popover="manual"
        role="listbox"
        aria-label={label}
        onMouseDown={e => e.preventDefault()}
        className="fixed inset-auto m-0 overflow-y-auto overscroll-contain rounded-xl border bg-white p-1 text-slate-800 shadow-lg">
        {open && matches.map((o, i) => (
          <div
            id={list + i}
            role="option"
            aria-selected={o.id === value}
            key={o.id}
            onClick={() => choose(o)}
            className={"flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-100 " + (active === i ? "bg-teal-50 text-teal-900" : "")}>
            <div className="min-w-0 break-words">
              <strong className="font-medium">{o.title}</strong>
              {o.detail && <p className="text-xs text-slate-600">{o.detail}</p>}
            </div>
            {value === o.id && <Check size={16} className="shrink-0"/>}
          </div>
        ))}
        {open && !matches.length && (
          <p className="p-3 text-sm text-slate-600">Sin coincidencias. Probá con otro dato.</p>
        )}
      </div>
    </div>
  )
}
