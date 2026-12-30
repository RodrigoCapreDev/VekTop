import React, { useEffect, useState } from "react"
import { Clock3, Zap } from "lucide-react"

const durationFormatterShort =
  typeof Intl !== "undefined" && typeof Intl.DurationFormat === "function"
    ? new Intl.DurationFormat("es-AR", { style: "short" })
    : null

const durationFormatterNarrow =
  typeof Intl !== "undefined" && typeof Intl.DurationFormat === "function"
    ? new Intl.DurationFormat("es-AR", { style: "narrow" })
    : null

export function elapsedSecondsSince(iso, nowMs = Date.now()) {
  if (!iso) return null
  const startMs = Date.parse(iso)
  if (Number.isNaN(startMs)) return null
  return Math.max(0, Math.floor((nowMs - startMs) / 1000))
}

export function formatWaitDuration(totalSeconds, compact = false) {
  if (totalSeconds === null || totalSeconds === undefined) return ""
  const secs = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(secs / 3600)
  const mins = Math.floor((secs % 3600) / 60)
  const remSecs = secs % 60

  const formatter = compact ? durationFormatterNarrow : durationFormatterShort
  if (formatter) {
    if (hours > 0) return formatter.format({ hours, minutes: mins })
    if (mins > 0) return formatter.format({ minutes: mins })
    return formatter.format({ seconds: remSecs })
  }

  if (hours > 0) return `${hours} h ${String(mins).padStart(2, "0")} min`
  if (mins > 0) return `${mins} min`
  return `${remSecs} s`
}

function toIsoDuration(totalSeconds) {
  const secs = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(secs / 3600)
  const mins = Math.floor((secs % 3600) / 60)
  const remSecs = secs % 60
  if (hours > 0) return `PT${hours}H${mins}M`
  if (mins > 0) return `PT${mins}M`
  return `PT${remSecs}S`
}

export function formatClockAr(iso) {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Buenos_Aires",
  })
}

export function waitTone(totalSeconds, neutral = false) {
  if (neutral) return "border-teal-200 bg-teal-50 text-teal-900"
  if (totalSeconds >= 30 * 60) return "border-red-200 bg-red-100 text-red-900"
  if (totalSeconds >= 15 * 60) return "border-amber-200 bg-amber-100 text-amber-950"
  return "border-sky-200 bg-sky-100 text-sky-900"
}

export function OverbookingBadge({ compact = false, large = false, className = "" }) {
  const sizeClass = large
    ? "px-3 py-1 text-base md:text-xl"
    : compact
      ? "px-1.5 py-0.5 text-[11px]"
      : "px-2 py-0.5 text-xs"
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border border-violet-200 bg-violet-100 font-semibold text-violet-900 ${sizeClass} ${className}`}>
      <Zap size={large ? 18 : compact ? 11 : 12} aria-hidden="true"/>
      Sobreturno
    </span>
  )
}

export default function WaitTimer({
  since,
  prefix = "",
  compact = false,
  large = false,
  neutral = false,
  className = "",
}) {
  const [nowMs, setNowMs] = useState(() => Date.now())
  const secs = elapsedSecondsSince(since, nowMs)
  const fastTick = secs !== null && secs < 60

  useEffect(() => {
    if (!since) return undefined
    setNowMs(Date.now())
    const interval = setInterval(() => setNowMs(Date.now()), fastTick ? 1000 : 15000)
    return () => clearInterval(interval)
  }, [since, fastTick])

  if (secs === null) return null

  const label = formatWaitDuration(secs, compact)
  const startedAt = formatClockAr(since)
  const sizeClass = large
    ? "gap-2 px-3.5 py-1.5 text-lg md:text-2xl"
    : compact
      ? "gap-1 px-1.5 py-0.5 text-[11px]"
      : "gap-1.5 px-2.5 py-1 text-xs"

  return (
    <time
      dateTime={toIsoDuration(secs)}
      title={startedAt ? `Desde las ${startedAt} h` : undefined}
      className={`inline-flex shrink-0 items-center rounded-full border font-semibold tabular-nums ${waitTone(secs, neutral)} ${sizeClass} ${className}`}>
      <Clock3 size={large ? 20 : compact ? 11 : 13} aria-hidden="true"/>
      {prefix ? `${prefix} ` : ""}{label}
    </time>
  )
}
