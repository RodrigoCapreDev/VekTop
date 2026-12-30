import React, { useId, useLayoutEffect, useRef, useState } from "react"
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react"
import { formatDay, localDay, shift } from "../data/mockData"

const pad = n => String(n).padStart(2, "0")
const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2024, i, 1).toLocaleString("es-AR", { month: "long" }))

function Calendar({ value, max, choose }) {
  const today = localDay()
  const [month, setMonth] = useState((value || today).slice(0, 7))
  const [year, number] = month.split("-").map(Number)
  const first = month + "-01"
  const offset = (new Date(first + "T12:00:00Z").getUTCDay() + 6) % 7
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate()
  const active = [value, today, first].find(day => day.startsWith(month))
  function moveDay(event, day) {
    const step = { ArrowDown: 7, ArrowUp: -7, ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = shift(day, step)
    if (max && next > max) return
    const grid = event.currentTarget.parentElement
    setMonth(next.slice(0, 7))
    requestAnimationFrame(() => grid.querySelector('[data-day="' + next + '"]')?.focus())
  }
  return <>
    <div className="mb-2 grid grid-cols-[2.25rem_1fr_auto_2.25rem] items-center gap-1 text-center">
      <button type="button" aria-label="Mes anterior" onClick={() => setMonth(shift(first, -1).slice(0, 7))}><ChevronLeft size={16}/></button>
      <span className="text-sm font-semibold capitalize">{months[number - 1]}</span>
      <select aria-label="Año" className="rounded-md bg-slate-50 p-1 text-sm" value={year}
        onChange={e => setMonth(e.target.value + "-" + pad(number))}>
        {Array.from({ length: 101 }, (_, i) => year - 50 + i).map(y => <option key={y}>{y}</option>)}
      </select>
      <button type="button" aria-label="Mes siguiente" onClick={() => setMonth(shift(first, last).slice(0, 7))}><ChevronRight size={16}/></button>
    </div>
    <div className="grid grid-cols-7 grid-rows-[auto_repeat(6,2.25rem)] gap-0.5 text-center text-sm">
      {["Lu","Ma","Mi","Ju","Vi","Sá","Do"].map(d => <span key={d} className="py-1 text-xs text-slate-500">{d}</span>)}
      {Array.from({ length: last }, (_, i) => {
        const day = month + "-" + pad(i + 1)
        return <button type="button" key={day} style={i ? undefined : { gridColumnStart: offset + 1 }}
          data-day={day} tabIndex={day === active ? 0 : -1} onKeyDown={event => moveDay(event, day)}
          aria-current={day === today ? "date" : undefined} aria-label={formatDay(day)}
          aria-pressed={value === day} disabled={!!max && day > max} onClick={() => choose(day)}>{i + 1}</button>
      })}
    </div>
    <button type="button" className="mt-2 w-full text-sm font-medium text-teal-700"
      disabled={!!max && today > max} onClick={() => choose(today)}>Hoy</button>
  </>
}

function TimeMenu({ value, choose }) {
  const [parts, setParts] = useState((value || "09:00").slice(0, 5).split(":"))
  const columns = useRef(null)
  useLayoutEffect(() => {
    for (const el of columns.current.children) {
      const selected = el.querySelector('[aria-pressed="true"]')
      if (selected) el.scrollTop = selected.offsetTop - el.clientHeight / 2 + selected.offsetHeight / 2
    }
  }, [])
  function move(event, index, limit) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = (Number(parts[index]) + step + limit) % limit
    const button = event.currentTarget.children[next]
    button.click()
    button.focus()
  }
  return <>
    <div className="mb-2 grid grid-cols-2 text-center text-xs font-medium text-slate-500"><span>Hora</span><span>Minutos</span></div>
    <div ref={columns} className="grid grid-cols-2 divide-x">
      {[24, 60].map((limit, index) => (
        <div key={limit} className="relative h-44 overflow-y-auto overscroll-contain px-2"
          role="group" aria-label={index ? "Minutos" : "Hora"} onKeyDown={event => move(event, index, limit)}>
          {Array.from({ length: limit }, (_, i) => pad(i)).map(n =>
            <button type="button" key={n} tabIndex={parts[index] === n ? 0 : -1}
              aria-pressed={parts[index] === n} className="w-full text-sm tabular-nums"
              onClick={() => setParts(parts.map((part, j) => index === j ? n : part))}>{n}</button>
          )}
        </div>
      ))}
    </div>
    <button type="button" className="primary mt-3 w-full" onClick={() => choose(parts.join(":"))}>Aplicar {parts.join(":")}</button>
  </>
}

export default function DateTimeField({ type, value, defaultValue, onChange, id, className, compact, ...props }) {
  const [local, setLocal] = useState(defaultValue || "")
  const current = value ?? local
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const input = useRef(null)
  const panel = useRef(null)
  const popupId = useId()
  const time = type === "time"
  const Icon = time ? Clock3 : CalendarDays
  const label = time ? "Elegir hora" : "Elegir fecha"

  useLayoutEffect(() => {
    const form = input.current.form
    const reset = () => setLocal(defaultValue || "")
    form?.addEventListener("reset", reset)
    return () => form?.removeEventListener("reset", reset)
  }, [defaultValue])

  useLayoutEffect(() => {
    if (!open) return
    const box = panel.current
    function position() {
      const rect = trigger.current.getBoundingClientRect()
      const top = rect.bottom + 6
      box.style.left = Math.max(8, Math.min(rect.left, innerWidth - box.offsetWidth - 8)) + "px"
      box.style.top = Math.max(8, top + box.offsetHeight < innerHeight - 8 ? top : rect.top - box.offsetHeight - 6) + "px"
    }
    const observer = new ResizeObserver(position)
    observer.observe(box)
    position()
    box.querySelector('button[tabindex="0"]')?.focus({ preventScroll: true })
    window.addEventListener("resize", position)
    window.addEventListener("scroll", position, true)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", position)
      window.removeEventListener("scroll", position, true)
    }
  }, [open])

  function choose(next) {
    // Dispatch a native change so parent forms also track unsaved edits.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input.current, next)
    input.current.dispatchEvent(new Event("change", { bubbles: true }))
    panel.current.hidePopover()
    trigger.current.focus({ preventScroll: true })
  }

  const display = time ? current.slice(0, 5) : current.split("-").reverse().join("/")
  return <>
    <button type="button" id={id} ref={trigger} popoverTarget={popupId} aria-expanded={open}
      aria-haspopup="dialog" disabled={props.disabled} aria-label={compact ? "Elegir día de la agenda" : undefined}
      className={compact ? "secondary" : className + " date-trigger"}>
      <Icon size={16} className="shrink-0 text-teal-700" aria-hidden="true"/>
      {compact ? (current === localDay() ? "Hoy" : "Elegir día") : display || label}
    </button>
    <input {...props} ref={input} type={type} value={current} className="sr-only" tabIndex={-1}
      aria-label={label} onChange={e => { setLocal(e.target.value); onChange?.(e) }}
      onInvalid={e => { e.preventDefault(); trigger.current.focus(); panel.current.showPopover() }}/>
    <div popover="auto" id={popupId} ref={panel} role="dialog" aria-label={label}
      className="date-panel" onToggle={e => setOpen(e.currentTarget.matches(":popover-open"))}>
      {open && (time ? <TimeMenu value={current} choose={choose}/> : <Calendar value={current} max={props.max} choose={choose}/>)}
      {!props.required && !compact && current && <button type="button" className="w-full text-xs text-slate-500" onClick={() => choose("")}>Limpiar</button>}
    </div>
  </>
}
