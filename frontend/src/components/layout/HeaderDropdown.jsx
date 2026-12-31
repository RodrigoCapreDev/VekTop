import React, { useEffect, useId, useRef, useState } from "react"

export default function HeaderDropdown({ label, triggerClass, triggerContent, children }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const trigger = useRef(null)
  const id = useId()
  useEffect(() => {
    if (!open) return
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

  return <div className="relative" ref={root} onKeyDown={event => {
    if (event.key === "Escape" && open) {
      setOpen(false)
      trigger.current.focus()
    }
  }}>
    <button type="button" ref={trigger} aria-label={label} aria-expanded={open} aria-controls={id}
      onClick={() => setOpen(!open)}
      className={triggerClass}>
      {triggerContent}
    </button>
    <div id={id} hidden={!open} onClick={event => {
      if (event.target.closest("a, button")) setOpen(false)
    }} className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border bg-white p-1.5 text-slate-800 shadow-lg">
      {children}
    </div>
  </div>
}
