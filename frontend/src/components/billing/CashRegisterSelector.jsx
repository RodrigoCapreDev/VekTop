import useFloatingPicker from "../useFloatingPicker"
import React, { useEffect, useId, useRef, useState } from "react"
import {
  AlertTriangle, Check, ChevronDown, Landmark, Lock, SlidersHorizontal, Unlock,
} from "lucide-react"
import { ars } from "../../data/billing"
import { shortDate } from "../../data/patients"

export default function CashRegisterSelector({
  registers = [],
  openSessions = [],
  allSessions = [],
  activeSession = null,
  defaultLabel = "Caja diaria",
  emptyLabel = "Sin jornada abierta",
  onSelectSession,
  onOpenRegister,
  onManageRegisters,
}) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const trigger = useRef(null)
  const menuId = useId()
  const menu = useRef(null)
  useFloatingPicker(open, trigger, menu, 336, 420)

  useEffect(() => {
    if (!open) return undefined
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener("pointerdown", dismiss)
    document.addEventListener("focusin", dismiss)
    return () => {
      document.removeEventListener("pointerdown", dismiss)
      document.removeEventListener("focusin", dismiss)
    }
  }, [open])

  const activeRegisters = registers.filter(r => r.active)
  const openByRegisterId = new Map(openSessions.map(s => [s.register_id, s]))
  const closedRegisters = activeRegisters.filter(r => !openByRegisterId.has(r.id))
  const dailyOpen = openSessions.filter(s => s.register_kind !== "periodic")
  const periodicOpen = openSessions.filter(s => s.register_kind === "periodic")

  function lastClosedFor(register) {
    return allSessions.find(
      s => s.status === "closed" && (s.register_id === register.id || s.name.toLowerCase() === register.name.toLowerCase())
    )
  }

  const pendingClose = Boolean(activeSession?.is_previous_day)
  const activeIsPeriodic = activeSession?.register_kind === "periodic"

  function renderSessionRow(session) {
    const selected = activeSession?.id === session.id
    const prev = Boolean(session.is_previous_day)
    const isPeriodic = session.register_kind === "periodic"
    return (
      <button
        key={session.id}
        type="button"
        onClick={() => {
          onSelectSession(session.id)
          setOpen(false)
        }}
        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
          selected
            ? isPeriodic
              ? "bg-sky-50 text-sky-950 ring-1 ring-inset ring-sky-200"
              : "bg-teal-50 text-teal-950 ring-1 ring-inset ring-teal-200"
            : "hover:bg-slate-50"
        }`}>
        <span className={`size-2 shrink-0 rounded-full ${
          prev ? "bg-amber-500" : isPeriodic ? "bg-sky-500" : "bg-emerald-500"
        }`}/>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-slate-900">{session.name}</span>
          <span className="block text-[11px] text-slate-500">
            {prev
              ? `Cierre pendiente (${shortDate(session.business_date)})`
              : isPeriodic
                ? `Desde ${shortDate(session.business_date)} · Transferencias y gastos`
                : `Abierta hoy · ${session.opened_by_name}`}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-xs font-semibold tabular-nums text-slate-900">
            {ars(session.expected_cash)}
          </span>
          {selected && (
            <span className={`inline-flex items-center gap-0.5 text-[11px] font-medium ${
              isPeriodic ? "text-sky-800" : "text-teal-800"
            }`}>
              <Check size={12}/>Activa
            </span>
          )}
        </span>
      </button>
    )
  }

  return (
    <div
      className="relative"
      ref={root}
      onKeyDown={event => {
        if (event.key === "Escape" && open) {
          setOpen(false)
          trigger.current?.focus()
        }
      }}>
      <button
        type="button"
        ref={trigger}
        aria-label="Seleccionar caja activa"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(v => !v)}
        className={`inline-flex min-h-10 max-w-full items-center gap-2.5 rounded-md border px-3 py-1.5 text-left text-sm transition-colors ${
          open
            ? "border-teal-600 bg-teal-50/40 ring-3 ring-teal-700/10"
            : "bg-white hover:border-teal-300 hover:bg-slate-50/60"
        }`}>
        <span
          className={`grid size-7 shrink-0 place-items-center rounded-lg ${
            !activeSession
              ? "bg-slate-100 text-slate-600"
              : pendingClose
                ? "bg-amber-100 text-amber-900"
                : activeIsPeriodic
                  ? "bg-sky-50 text-sky-800"
                  : "bg-teal-50 text-teal-800"
          }`}>
          {!activeSession ? <Lock size={15}/> : pendingClose ? <AlertTriangle size={15}/> : <Landmark size={15}/>}
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block text-[11px] font-medium text-slate-500">
            {activeSession ? (activeIsPeriodic ? "Caja periódica" : "Caja diaria") : defaultLabel}
          </span>
          {activeSession ? (
            <span className="flex items-center gap-1.5 truncate font-semibold text-slate-900">
              <span className={`size-1.5 shrink-0 rounded-full ${
                pendingClose ? "bg-amber-500" : activeIsPeriodic ? "bg-sky-500" : "bg-emerald-500"
              }`}/>
              <span className="truncate">{activeSession.name}</span>
              <span className={`shrink-0 text-xs tabular-nums ${
                pendingClose ? "text-amber-800" : activeIsPeriodic ? "text-sky-800" : "text-teal-800"
              }`}>
                {pendingClose ? shortDate(activeSession.business_date) : ars(activeSession.expected_cash)}
              </span>
            </span>
          ) : (
            <span className="block truncate font-semibold text-slate-700">{emptyLabel}</span>
          )}
        </span>
        <ChevronDown
          size={16}
          className={`ml-1 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180 text-teal-800" : ""}`}
        />
      </button>

      <div
        id={menuId}
        ref={menu}
        popover="manual"
        hidden={!open}
        className="fixed inset-auto z-40 m-0 overflow-y-auto overscroll-contain rounded-xl border bg-white p-1.5 text-slate-800 shadow-lg">
        {/* Cajas diarias abiertas */}
        {!!dailyOpen.length && (
          <div className="p-1">
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Cajas diarias abiertas ({dailyOpen.length})
            </p>
            <div className="space-y-0.5">
              {dailyOpen.map(renderSessionRow)}
            </div>
          </div>
        )}

        {/* Cajas periódicas / mensuales abiertas */}
        {!!periodicOpen.length && (
          <div className={`p-1 ${dailyOpen.length ? "mt-1 border-t pt-2" : ""}`}>
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Cajas periódicas ({periodicOpen.length})
            </p>
            <div className="space-y-0.5">
              {periodicOpen.map(renderSessionRow)}
            </div>
          </div>
        )}

        {/* Cajas cerradas listas para abrir */}
        {!!closedRegisters.length && (
          <div className={`p-1 ${openSessions.length ? "mt-1 border-t pt-2" : ""}`}>
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Cajas cerradas ({closedRegisters.length})
            </p>
            <div className="space-y-0.5">
              {closedRegisters.map(reg => {
                const last = lastClosedFor(reg)
                const isPeriodic = reg.kind === "periodic"
                return (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      onOpenRegister(reg.id)
                    }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm hover:bg-slate-50">
                    <span className="size-2 shrink-0 rounded-full bg-slate-300"/>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate font-medium text-slate-800">
                        <span className="truncate">{reg.name}</span>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-500">
                          {isPeriodic ? "Periódica" : "Diaria"}
                        </span>
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        {last ? `Último cierre: ${ars(last.counted_cash)}` : "Sin cierres previos"}
                      </span>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 text-xs font-semibold text-teal-800">
                      <Unlock size={12}/>Abrir
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {!openSessions.length && !closedRegisters.length && (
          <div className="px-3 py-3 text-xs text-slate-600">
            Todavía no hay cajas configuradas en esta sede.
          </div>
        )}

        {/* Pie: administrar cajas fijas */}
        <div className="mt-1 border-t p-1 pt-1.5">
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              onManageRegisters()
            }}
            className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-50/70">
            <SlidersHorizontal size={14}/>
            Administrar cajas de la clínica
          </button>
        </div>
      </div>
    </div>
  )
}
