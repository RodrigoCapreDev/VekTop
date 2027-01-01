import React, { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import {
  Activity, ArrowUpRight, CalendarDays, ChevronRight, Clock3, Landmark, Receipt,
  RefreshCw, ShoppingBag, Stethoscope, Wallet,
} from "lucide-react"
import { authenticatedRequest as api } from "../useSession"
import { ars } from "../data/billing"

const waiting = "/consultas?vista=espera"
const ongoing = "/consultas?vista=atencion"
const orders = "/caja?vista=open"

function PatientList({ title, icon: Icon, to, rows, empty, kind, canResume }) {
  return <section className="min-w-0">
    <Link to={to} className="group mb-1 flex items-center gap-2 py-2 font-semibold hover:text-teal-800">
      <Icon size={18} className="text-teal-700"/><h2>{title}</h2>
      <ArrowUpRight size={16} className="ml-auto text-slate-400 group-hover:text-teal-800"/>
    </Link>
    {!rows.length && <p className="py-3 text-sm text-slate-500">{empty}</p>}
    {rows.map(row => {
      const resume = kind === "ongoing" && canResume
      const detail = row.procedure || row.professional
      return <Link key={row.id} to={resume ? "/consultas/" + row.patient_id + "/" + row.id : "/pacientes/" + row.patient_id}
        className="flex items-center gap-3 rounded-md py-2.5 text-sm hover:bg-slate-50">
        <time className="w-11 shrink-0 text-center font-semibold tabular-nums text-teal-800">{row.time}</time>
        <span className="min-w-0 flex-1">
          <span className="block truncate"><strong>{row.patient}</strong> · {row.owner}</span>
          <span className="block truncate text-xs text-slate-500">{detail} · {row.room}</span>
        </span>
        {resume && <span className="text-xs font-medium text-teal-800">Continuar</span>}
        {row.in_progress && <span className="text-xs font-medium text-teal-800">En curso</span>}
        {kind === "agenda" && <span className={"hidden text-xs font-medium sm:block " +
          (row.status === "confirmed" ? "text-teal-800" : "text-amber-800")}>
          {row.status === "confirmed" ? "Confirmado" : "Pendiente"}
        </span>}
        <ChevronRight size={14} className="shrink-0 text-slate-400"/>
      </Link>
    })}
  </section>
}

export default function HomePage({ account }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(true)
  const [revision, refresh] = useState(0)
  const vet = account.role === "veterinarian"
  const admin = account.role === "admin"
  const agenda = vet ? "/mis-turnos" : "/agenda"

  useEffect(() => {
    let active = true
    let pending = false
    async function load() {
      if (pending || document.hidden) return
      pending = true
      setBusy(true)
      try {
        const result = await api("home")
        if (active) { setData(result); setError("") }
      } catch (err) {
        if (active) setError(err.message)
      } finally {
        pending = false
        if (active) setBusy(false)
      }
    }
    load()
    const timer = setInterval(load, 60000)
    document.addEventListener("visibilitychange", load)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener("visibilitychange", load)
    }
  }, [revision])

  const metrics = data && [
    [agenda, CalendarDays, vet ? "Mis turnos de hoy" : "Turnos de hoy", data.appointments],
    [waiting, Clock3, "En espera", data.waiting_count],
    [ongoing, Stethoscope, "En atención", data.ongoing_count],
    vet ? ["/quirofano", Activity, "Cirugías pendientes o en curso", data.surgery_count]
      : [orders, Receipt, "Comandas abiertas", data.orders],
    ...(admin ? [["/caja?vista=payments", Wallet, "Cobrado neto hoy", ars(data.net)]] : []),
  ]
  return <div className="min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Inicio</h1>
        <p className="text-sm first-letter:uppercase text-slate-600">{data && new Date(data.date + "T12:00:00")
          .toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })}</p>
      </div>
      <div className="flex items-center gap-2">
        {data && <span className="hidden text-xs text-slate-500 sm:block">Actualizado a las {data.time}</span>}
        <button className="secondary" aria-label="Actualizar inicio" title="Actualizar" disabled={busy}
          onClick={() => refresh(i => i + 1)}><RefreshCw size={15}/></button>
        <Link to={agenda} className="primary"><CalendarDays size={16}/>{vet ? "Mis turnos" : "Ver agenda"}</Link>
      </div>
    </div>
    {error && <p role="alert" className="mt-4 text-sm text-amber-800">No se pudo actualizar el inicio. {error}</p>}
    {!data && busy && <div role="status" className="my-5 grid gap-6 motion-safe:animate-pulse">
      <span className="sr-only">Cargando el resumen del día</span>
      <div className="h-24 rounded-xl bg-slate-100"/>
      {[1,2,3,4].map(n => <div key={n} className="h-10 rounded-md bg-slate-50"/>)}
    </div>}
    {data && <>
      <div className={"my-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-50 p-2 " + (admin ? "lg:grid-cols-5" : "lg:grid-cols-4")}>
        {metrics.map(([to, Icon, label, value]) => <Link key={to} to={to}
          className="rounded-md px-3 py-2 hover:bg-white hover:shadow-sm last:odd:col-span-2 lg:last:odd:col-span-1">
          <span className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <Icon size={15} className="shrink-0 text-teal-700"/>{label}</span>
          <strong className="mt-1 block break-words text-xl font-semibold tabular-nums">{value}</strong>
        </Link>)}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:gap-9">
        <div className="grid min-w-0 content-start gap-5">
          <PatientList title="Próximos turnos" icon={CalendarDays} to={agenda} rows={data.upcoming}
            kind="agenda" empty="Sin próximos turnos para hoy."/>
          <PatientList title="Quirófano" icon={Activity} to="/quirofano" rows={data.surgeries}
            empty="Sin cirugías pendientes para hoy."/>
        </div>
        <div className="grid min-w-0 content-start gap-5 lg:border-l lg:pl-8">
          <PatientList title="Sala de espera" icon={Clock3} to={waiting} rows={data.waiting}
            empty="No hay pacientes esperando."/>
          <PatientList title="Consultas en curso" icon={Stethoscope} to={ongoing} rows={data.ongoing}
            kind="ongoing" canResume={vet || admin} empty="No hay consultas en curso."/>
          {admin && <section>
            <Link to="/caja" className="flex items-center gap-2 py-2 font-semibold hover:text-teal-800">
              <Landmark size={18} className="text-teal-700"/>Cajas abiertas<ArrowUpRight size={16} className="ml-auto text-slate-400"/>
            </Link>
            {!data.registers.length && <p className="py-2 text-sm text-slate-500">No hay cajas abiertas.</p>}
            {data.registers.map(r => <Link key={r.name} to={r.kind === "periodic" ? "/caja?tipo=otras" : "/caja"}
              className="flex justify-between gap-2 py-2 text-sm hover:text-teal-800">{r.name}
              <span className={r.overdue ? "text-amber-800" : "text-teal-800"}>
                {r.overdue ? "Cierre pendiente" : r.kind === "periodic" ? "Periódica" : "Diaria"}
              </span></Link>)}
            <Link to="/caja?vista=closed" className="mt-2 flex items-center gap-2 border-t pt-3 text-sm font-medium text-teal-800">
              <ShoppingBag size={16}/>Ventas cerradas hoy <strong className="ml-auto">{data.sales}</strong>
            </Link>
          </section>}
        </div>
      </div>
    </>}
  </div>
}
