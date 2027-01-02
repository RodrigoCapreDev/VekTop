import useFloatingPicker from "./useFloatingPicker"
import React, { useEffect, useId, useRef, useState } from "react"
import { Check, Search, X } from "lucide-react"

const normalize = text => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\s()+.-]/g, "")

export default function SearchPicker({
  options = [],
  onSearch = null,
  onSelectOption = null,
  selectedOption = null,
  value,
  onChange,
  label,
  placeholder,
  id,
  name,
  requireQuery = false,
}) {
  const list = useId()
  const control = useRef(null)
  const input = useRef(null)
  const listbox = useRef(null)
  const seq = useRef(0)

  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState(false)
  const [index, setIndex] = useState(0)
  const [remote, setRemote] = useState({ query: "", items: [], loading: false })
  const [remembered, setRemembered] = useState(null)

  const selected =
    options.find(o => o.id === value) ||
    remote.items.find(o => o.id === value) ||
    (selectedOption?.id === value ? selectedOption : null) ||
    (remembered?.id === value ? remembered : null)

  const showSelected = Boolean(selected && !editing)
  const trimmed = query.trim()
  const term = normalize(query)
  const open = editing && (!requireQuery || term.length > 0)

  useEffect(() => {
    if (!onSearch || !editing) return
    if (!trimmed) {
      seq.current += 1
      setRemote({ query: "", items: [], loading: false })
      return
    }
    const callId = ++seq.current
    setRemote(prev => ({ ...prev, query: trimmed, loading: true }))
    const timer = setTimeout(() => {
      Promise.resolve(onSearch(trimmed))
        .then(items => {
          if (callId === seq.current) {
            setRemote({ query: trimmed, items: Array.isArray(items) ? items : [], loading: false })
            setIndex(0)
          }
        })
        .catch(() => {
          if (callId === seq.current) {
            setRemote({ query: trimmed, items: [], loading: false })
          }
        })
    }, 180)
    return () => clearTimeout(timer)
  }, [onSearch, editing, trimmed])

  const isRemoteLoading = Boolean(onSearch && trimmed && (remote.loading || remote.query !== trimmed))
  const matches = !open
    ? []
    : onSearch && trimmed
      ? (isRemoteLoading ? [] : remote.items)
      : options.filter(o => normalize([o.title, o.detail, o.keywords].join(" ")).includes(term))

  const active = Math.min(index, Math.max(0, matches.length - 1))

  useEffect(() => {
    if (editing) input.current?.focus()
  }, [editing])

  useFloatingPicker(open, control, listbox)

  useEffect(() => {
    if (open && matches.length) document.getElementById(list + active)?.scrollIntoView({ block: "nearest" })
  }, [active, open, list, matches.length])

  function choose(option) {
    setRemembered(option)
    setQuery("")
    setEditing(false)
    setIndex(0)
    onSelectOption?.(option)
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
                setRemembered(null)
                onSelectOption?.(null)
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
            aria-activedescendant={open && matches.length ? list + active : undefined}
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
            onClick={() => { setRemembered(null); onSelectOption?.(null); onChange(""); setQuery(""); setEditing(true) }}>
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
        {open && isRemoteLoading && (
          <p className="p-3 text-sm text-slate-500">Buscando…</p>
        )}
        {open && !isRemoteLoading && matches.map((o, i) => (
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
        {open && !isRemoteLoading && !matches.length && (
          <p className="p-3 text-sm text-slate-600">Sin coincidencias. Probá con otro dato.</p>
        )}
      </div>
    </div>
  )
}
