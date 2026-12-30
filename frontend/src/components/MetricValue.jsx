import React from "react"

export default function MetricValue({ pending, value }) {
  if (pending) {
    return <span aria-hidden="true" className="inline-block h-2 w-3 rounded bg-slate-100 align-middle"/>
  }

  return <span key={value} className="metric-value inline-block tabular-nums">{value}</span>
}
