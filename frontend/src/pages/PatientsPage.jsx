import React from "react"
import { Link, useOutletContext } from "react-router-dom"
import { ArrowRight, ArrowUpRight, Cat, Dog, Plus, Search } from "lucide-react"
import { ageWeight, shortDate } from "../data/patients"
import { isCatSpecies } from "../data/remoteSearch"
import PaginationBar from "../components/PaginationBar"

const speciesTabs = [
  ["all", "Todos"],
  ["dog", "Perros"],
  ["cat", "Gatos"],
]

const statusTabs = [
  ["active", "Activos"],
  ["deceased", "Fallecidos"],
]

export default function PatientsPage({
  patients,
  totalCount = patients.length,
  page = 1,
  totalPages = 1,
  pageSize = 50,
  loading = false,
  error = "",
  search = "",
  onSearchChange,
  speciesFilter = "all",
  onSpeciesChange,
  statusFilter = "active",
  onStatusChange,
  onPageChange,
}) {
  const { toggle } = useOutletContext()
  const isDeceasedView = statusFilter === "deceased"
  const formattedCount = Number(totalCount || 0).toLocaleString("es-AR")
  const countLabel = isDeceasedView
    ? (totalCount === 1 ? "1 paciente fallecido" : `${formattedCount} pacientes fallecidos`)
    : (totalCount === 1 ? "1 mascota" : `${formattedCount} mascotas`)

  return <>
    <div className="flex flex-wrap items-center gap-3">
      {toggle}
      <h1 className="text-2xl font-semibold tracking-tight">Pacientes</h1>
      <span className="text-sm text-slate-600 tabular-nums">
        {isDeceasedView
          ? countLabel
          : search.trim() || speciesFilter !== "all"
            ? `${countLabel} encontradas`
            : `${countLabel} registradas`}
      </span>
    </div>
    <div className="my-5 flex flex-wrap items-center gap-3">
      <label className="relative w-full max-w-md">
        <Search size={16} className="absolute left-3 top-3 text-slate-500"/>
        <input
          className="field mt-0 pl-9"
          type="search"
          placeholder="Buscar por mascota, tutor, teléfono, raza o ficha…"
          aria-label="Buscar paciente"
          value={search}
          onChange={e => onSearchChange?.(e.target.value)}
        />
      </label>
      <div className="flex rounded-md bg-slate-100 p-1">
        {speciesTabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={speciesFilter === key}
            className="rounded px-3 py-1 text-sm aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
            onClick={() => onSpeciesChange?.(key)}>
            {label}
          </button>
        ))}
      </div>
      {onStatusChange && (
        <div className="flex rounded-md bg-slate-100 p-1">
          {statusTabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={statusFilter === key}
              className="rounded px-3 py-1 text-sm aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
              onClick={() => onStatusChange(key)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <Link className="primary md:ml-auto" to="/pacientes/nuevo"><Plus size={16}/>Nuevo paciente</Link>
    </div>

    {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}

    <div className={"shrink-0 overflow-hidden rounded-xl border text-sm transition-opacity " + (loading ? "opacity-60" : "")}>
      <div className="hidden rounded-t-lg bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 xl:grid xl:grid-cols-[1.25fr_1fr_1.2fr_1fr_1.7fr_0.7fr]">
        {["Mascota", isDeceasedView ? "Fallecimiento" : "Edad / Peso", "Cliente", "Ficha", "Alerta", "Perfil"].map(s => <span key={s}>{s}</span>)}
      </div>
      {patients.map(p => {
        const Icon = isCatSpecies(p.species) ? Cat : Dog
        const isDeceased = Boolean(p.deceasedOn)
        return (
          <article key={p.id} className="profile-cell grid items-center gap-y-3 border-t p-4 sm:grid-cols-2 xl:grid-cols-[1.25fr_1fr_1.2fr_1fr_1.7fr_0.7fr]">
            <div className="flex min-w-0 items-center gap-2 pr-2">
              <span className={"grid size-9 shrink-0 place-items-center rounded-full " + (isDeceased ? "bg-slate-100 text-slate-500" : "bg-teal-50 text-teal-700")}>
                <Icon size={18}/>
              </span>
              <div className="min-w-0">
                <h2 className="truncate font-semibold">{p.pet}</h2>
                <p className="truncate text-xs text-slate-600">{[p.species, p.breed, p.color].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
            <div>
              {isDeceased ? (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  Fallecido · {shortDate(p.deceasedOn)}
                </span>
              ) : (
                <span>{ageWeight(p)}</span>
              )}
            </div>
            <div className="min-w-0 pr-2">
              {p.ownerId ? (
                <Link to={"/clientes/" + p.ownerId}
                  className="group profile-extra -mx-1.5 inline-flex max-w-full flex-col rounded-md px-1.5 py-0.5 hover:underline">
                  <span className="inline-flex items-center gap-1 font-medium text-teal-800 group-hover:underline">
                    <span className="truncate">{p.owner}</span>
                    <ArrowUpRight size={14} aria-hidden="true" className="shrink-0 opacity-75 group-hover:opacity-100"/>
                  </span>
                  <span className="truncate text-xs text-slate-600">{p.phone || "Sin teléfono"}</span>
                </Link>
              ) : (
                <>
                  <span className="block truncate font-medium text-slate-900">{p.owner}</span>
                  <p className="text-xs text-slate-600">{p.phone || "Sin teléfono"}</p>
                </>
              )}
            </div>
            <span>{p.record}</span>
            <span className="truncate pr-3 text-amber-800" title={p.alert}>{p.alert || "—"}</span>
            <Link to={"/pacientes/" + p.id} aria-label={"Ver perfil de " + p.pet}
              className="profile-link flex items-center gap-1 font-medium text-teal-700">
              Ver perfil <ArrowRight size={15}/>
            </Link>
          </article>
        )
      })}
      {!patients.length && (
        <p className="p-6 text-center text-slate-600">
          {isDeceasedView
            ? "No encontramos pacientes fallecidos con esos datos."
            : "No encontramos pacientes con esos datos."}
        </p>
      )}
    </div>

    <PaginationBar
      page={page}
      totalPages={totalPages}
      totalCount={totalCount}
      pageSize={pageSize}
      loading={loading}
      onPageChange={onPageChange}
    />
  </>
}
