"use client"

import { useEffect, useLayoutEffect, useRef } from "react"
import { gsap } from "gsap"
import { Button } from "@/components/ui/button"
import { prefersReducedMotion } from "@/lib/motion"

export const fieldLabel = "mb-1 block text-xs font-medium text-muted-foreground"
export const fieldSelect = "h-9 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground"

/** Ventana con formulario: aparece con un pequeño rebote y se cierra con Esc o tocando fuera. */
export function FormModal({
  title,
  onClose,
  onSubmit,
  busy,
  submitLabel = "Guardar",
  onDelete,
  wide,
  children,
}: {
  title: string
  onClose: () => void
  onSubmit: () => void | Promise<void>
  busy?: boolean
  submitLabel?: string
  onDelete?: () => void
  /** Ventana ancha, para textos largos. */
  wide?: boolean
  children: React.ReactNode
}) {
  const ref = useRef<HTMLFormElement>(null)
  useLayoutEffect(() => {
    if (!prefersReducedMotion() && ref.current) gsap.fromTo(ref.current, { opacity: 0, y: -14, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: "back.out(1.6)", clearProps: "transform" })
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-3 backdrop-blur-xs sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        ref={ref}
        onSubmit={(e) => {
          e.preventDefault()
          void onSubmit()
        }}
        className={`max-h-[88dvh] w-full ${wide ? "max-w-3xl" : "max-w-md"} overflow-y-auto rounded-[22px] border border-[var(--rim)] bg-popover p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-pop)] sm:p-6`}
      >
        <h2 className="mb-4 text-lg font-bold">{title}</h2>
        <div className="grid gap-3">{children}</div>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          {onDelete && <Button type="button" variant="destructive" onClick={onDelete} disabled={busy}>Borrar</Button>}
          <span className="flex-1" />
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button type="submit" disabled={busy}>{busy ? "Guardando…" : submitLabel}</Button>
        </div>
      </form>
    </div>
  )
}
