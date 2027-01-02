import React, { useEffect, useId, useRef, useState } from "react"
import { Filter } from "lucide-react"
import useFloatingPicker from "./useFloatingPicker"

export default function FilterMenu({ label, title, active, children }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const panel = useRef(null)
  const id = useId()
  useFloatingPicker(open, trigger, panel, 294, 420)

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!open) return
    function dismiss(event) {
      if (!panel.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false)
    }
    function escape(event) {
      if (event.key === "Escape") close()
    }
    document.addEventListener("pointerdown", dismiss)
    document.addEventListener("focusin", dismiss)
    document.addEventListener("keydown", escape)
    return () => {
      document.removeEventListener("pointerdown", dismiss)
      document.removeEventListener("focusin", dismiss)
      document.removeEventListener("keydown", escape)
    }
  }, [open])

  return <>
    <button ref={trigger} type="button" title={title} aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(!open)}
      className={"secondary hover:border-teal-500 aria-expanded:border-teal-600 aria-expanded:bg-teal-50 " +
        (active ? "border-teal-500 text-teal-900" : "text-slate-700")}>
      <Filter size={17} className="text-teal-700"/>{label}
    </button>
    {open && <div id={id} ref={panel} popover="manual" role="group" aria-label={title}
      className="fixed inset-auto z-50 m-0 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white text-sm text-slate-900 shadow-lg">
      {children(close)}
    </div>}
  </>
}
