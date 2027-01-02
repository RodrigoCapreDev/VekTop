import React, { useEffect, useId, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Cat, Dog, Search, TriangleAlert, User, X } from "lucide-react"
import { authenticatedRequest as api } from "../../useSession"
import { isCatSpecies } from "../../data/remoteSearch"

export default function GlobalSearch() {
  const navigate = useNavigate()
  const listId = useId()
  const containerRef = useRef(null)
  const inputRef = useRef(null)

  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState({ pets: [], owners: [] })
  const [activeIndex, setActiveIndex] = useState(0)

  const trimmed = query.trim()

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        inputRef.current?.focus()
        setOpen(true)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  useEffect(() => {
    function onPointerDown(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener("pointerdown", onPointerDown)
    return () => document.removeEventListener("pointerdown", onPointerDown)
  }, [])

  useEffect(() => {
    if (!trimmed) {
      setResults({ pets: [], owners: [] })
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    const timer = setTimeout(() => {
      const qs = encodeURIComponent(trimmed)
      Promise.all([api("patients?limit=6&q=" + qs), api("clients?limit=4&q=" + qs)])
        .then(([pets, owners]) => {
          if (active) {
            setResults({ pets, owners })
            setActiveIndex(0)
          }
        })
        .catch(() => {
          if (active) setResults({ pets: [], owners: [] })
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }, 180)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [trimmed])

  const flatItems = [
    ...results.pets.map(p => ({
      kind: "pet",
      key: "pet-" + p.id,
      to: "/pacientes/" + p.id,
      data: p,
    })),
    ...results.owners.map(o => ({
      kind: "owner",
      key: "owner-" + o.id,
      to: "/clientes/" + o.id,
      data: o,
    })),
  ]

  function choose(item) {
    setOpen(false)
    setQuery("")
    navigate(item.to)
  }

  function handleKeyDown(e) {
    if (e.key === "Escape") {
      setOpen(false)
      inputRef.current?.blur()
      return
    }
    if (!open || !flatItems.length) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActiveIndex(i => (i + 1) % flatItems.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveIndex(i => (i - 1 + flatItems.length) % flatItems.length)
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault()
      choose(flatItems[activeIndex] || flatItems[0])
    }
  }

  const showDropdown = open && Boolean(trimmed)

  return (
    <search ref={containerRef} className="relative min-w-0 max-w-xl flex-1 lg:my-2 lg:ml-auto">
      <div className="relative flex items-center">
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 text-slate-500"/>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-label="Buscar paciente o cliente"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={listId}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={e => { setQuery(e.target.value); setOpen(true) }}
          onKeyDown={handleKeyDown}
          placeholder="Buscar paciente o cliente… (Ctrl+K)"
          className="field mt-0 pl-9 pr-9"
        />
        {query && (
          <button
            type="button"
            aria-label="Limpiar búsqueda"
            onClick={() => { setQuery(""); inputRef.current?.focus() }}
            className="absolute right-2 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={15}/>
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          id={listId}
          role="listbox"
          aria-label="Resultados de búsqueda"
          className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-96 overflow-y-auto rounded-xl border bg-white p-1.5 text-sm shadow-xl"
        >
          {loading && <p className="px-3 py-2 text-xs text-slate-500">Buscando…</p>}
          {!loading && !flatItems.length && (
            <div className="px-3 py-3 text-xs text-slate-600">
              No encontramos mascotas ni clientes con «{trimmed}».
              <button
                type="button"
                className="ml-2 font-medium text-teal-700 hover:underline"
                onClick={() => { setOpen(false); navigate("/pacientes") }}
              >
                Ir a Pacientes
              </button>
              <button
                type="button"
                className="ml-2 font-medium text-teal-700 hover:underline"
                onClick={() => { setOpen(false); navigate("/clientes") }}
              >
                Ir a Clientes
              </button>
            </div>
          )}

          {!loading && !!results.pets.length && (
            <div>
              <p className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Mascotas
              </p>
              {results.pets.map((p, idx) => {
                const Icon = isCatSpecies(p.species) ? Cat : Dog
                const selected = idx === activeIndex
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => choose(flatItems[idx])}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${
                      selected ? "bg-teal-50 text-teal-950" : "hover:bg-slate-50"
                    }`}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-100 text-teal-800">
                      <Icon size={16}/>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold">{p.name}</span>
                        <span className="shrink-0 text-xs text-slate-500">{p.record_number}</span>
                        {p.alert && (
                          <TriangleAlert size={13} aria-label={"Alerta: " + p.alert} className="shrink-0 text-amber-600"/>
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-600">
                        {[p.species, p.breed].filter(Boolean).join(" · ")} · Cliente: {p.owner.full_name} ({p.owner.phone})
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {!loading && !!results.owners.length && (
            <div className={results.pets.length ? "mt-1 border-t pt-1" : ""}>
              <p className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Clientes
              </p>
              {results.owners.map((o, idx) => {
                const flatIdx = results.pets.length + idx
                const selected = flatIdx === activeIndex
                const petsLabel = o.pets_count === 0
                  ? "Mostrador"
                  : o.pets_count === 1
                    ? "1 mascota"
                    : `${o.pets_count} mascotas`
                return (
                  <button
                    key={o.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActiveIndex(flatIdx)}
                    onClick={() => choose(flatItems[flatIdx])}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${
                      selected ? "bg-teal-50 text-teal-950" : "hover:bg-slate-50"
                    }`}
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-700">
                      <User size={16}/>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold">{o.full_name}</span>
                        <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          {petsLabel}
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-600">
                        {[o.phone, o.document ? "DNI " + o.document : "", o.email].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </search>
  )
}
