import { useLayoutEffect } from "react"

export default function useFloatingPicker(open, control, listbox, minWidth = 0, maxH = 224) {
  useLayoutEffect(() => {
    const box = listbox.current
    if (!box) return undefined
    if (!open) {
      if (box.hidePopover && box.matches(":popover-open")) box.hidePopover()
      return undefined
    }
    if (box.showPopover && !box.matches(":popover-open")) {
      try { box.showPopover() } catch { /* fallback if popover unsupported */ }
    }
    function position() {
      const anchor = control.current
      if (!anchor || !box) return
      const rect = anchor.getBoundingClientRect()
      const width = Math.min(Math.max(rect.width, minWidth), window.innerWidth - 16)
      const spaceBelow = window.innerHeight - rect.bottom - 12
      const spaceAbove = rect.top - 12
      const openUp = spaceBelow < Math.min(maxH, 200) && spaceAbove > spaceBelow
      box.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + "px"
      box.style.width = width + "px"
      box.style.maxHeight = Math.max(110, Math.min(maxH, openUp ? spaceAbove : spaceBelow)) + "px"
      if (openUp) {
        box.style.top = ""
        box.style.bottom = (window.innerHeight - rect.top + 4) + "px"
      } else {
        box.style.bottom = ""
        box.style.top = (rect.bottom + 4) + "px"
      }
    }
    const observer = new ResizeObserver(position)
    observer.observe(box)
    if (control.current) observer.observe(control.current)
    position()
    window.addEventListener("resize", position)
    window.addEventListener("scroll", position, true)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", position)
      window.removeEventListener("scroll", position, true)
    }
  }, [open, control, listbox, minWidth, maxH])
}
