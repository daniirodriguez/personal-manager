"use client"

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { AlertDialog } from "radix-ui"
import { gsap } from "gsap"
import { prefersReducedMotion } from "@/lib/motion"
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/*
 * Avisos y confirmaciones propios, en lugar de alert() y confirm() del
 * navegador (que en el iPhone se ven pobres y bloquean la página).
 *
 *   notify("Venta registrada", "success")
 *   if (!(await confirmAction({ message: "¿Borrar?", destructive: true }))) return
 */

type Kind = "success" | "error" | "info"
interface Toast {
  id: number
  message: string
  kind: Kind
}
interface ConfirmRequest {
  title?: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
}
interface PendingConfirm extends ConfirmRequest {
  resolve: (ok: boolean) => void
}

type Listener = () => void
let toasts: Toast[] = []
let confirmQueue: PendingConfirm[] = []
let nextId = 1
const listeners = new Set<Listener>()
const emit = () => listeners.forEach((l) => l())

/** Mensaje flotante que desaparece solo. Los errores duran más. */
export function notify(message: string, kind: Kind = "info") {
  const id = nextId++
  toasts = [...toasts, { id, message, kind }]
  emit()
  setTimeout(() => dismiss(id), kind === "error" ? 9000 : 5000)
}

function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

/** Ventana de confirmación. Devuelve true si el usuario acepta. */
export function confirmAction(request: ConfirmRequest | string): Promise<boolean> {
  const req = typeof request === "string" ? { message: request } : request
  return new Promise((resolve) => {
    confirmQueue = [...confirmQueue, { ...req, resolve }]
    emit()
  })
}

function answer(ok: boolean) {
  const [current, ...rest] = confirmQueue
  confirmQueue = rest
  emit()
  current?.resolve(ok)
}

const ICONS = { success: CheckCircle2, error: AlertTriangle, info: Info }
const TONES: Record<Kind, string> = {
  success: "border-emerald-500/30 text-emerald-300",
  error: "border-red-500/40 text-red-300",
  info: "border-primary/30 text-primary",
}

const noop = () => () => {}

export function FeedbackHost() {
  const [, setVersion] = useState(0)
  // true solo en el navegador (document.body no existe al renderizar en el servidor).
  const mounted = useSyncExternalStore(noop, () => true, () => false)
  const confirmButton = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const toastBox = useRef<HTMLDivElement>(null)
  const seenToasts = useRef(new Set<number>())

  useEffect(() => {
    const listener = () => setVersion((v) => v + 1)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }, [])

  const pending = confirmQueue[0]

  // Animaciones: los avisos nuevos caen con un pequeño rebote; la ventana aparece igual.
  useLayoutEffect(() => {
    if (prefersReducedMotion() || !toastBox.current) return
    toastBox.current.querySelectorAll<HTMLElement>("[data-toast]").forEach((el) => {
      const id = Number(el.dataset.toast)
      if (seenToasts.current.has(id)) return
      seenToasts.current.add(id)
      gsap.fromTo(el, { opacity: 0, y: -12, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "back.out(1.6)", clearProps: "transform" })
    })
  })
  useLayoutEffect(() => {
    if (!pending || prefersReducedMotion() || !dialogRef.current) return
    gsap.fromTo(dialogRef.current, { opacity: 0, y: -14, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: "back.out(1.6)", clearProps: "transform" })
  }, [pending])


  // Se dibuja directamente en <body>: si no, quedaría por detrás de la ficha del
  // artículo y de otras ventanas, que también van sobre la página entera.
  if (!mounted) return null
  return createPortal(
    <>
      <div
        ref={toastBox}
        data-feedback-toasts
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-3 z-[200] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-4 sm:top-auto sm:bottom-6 sm:items-end"
      >
        {toasts.map((t) => {
          const Icon = ICONS[t.kind]
          return (
            <div
              key={t.id}
              data-toast={t.id}
              role={t.kind === "error" ? "alert" : "status"}
              className={cn(
                "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border bg-popover px-4 py-3 text-sm text-popover-foreground shadow-[var(--shadow-pop)]",
                TONES[t.kind],
              )}
            >
              <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p className="flex-1 whitespace-pre-line text-popover-foreground">{t.message}</p>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Cerrar aviso"
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
          )
        })}
      </div>

      {/*
        La confirmación usa la misma librería de ventanas que la ficha del artículo
        (Radix). Así sabe que va por encima de ella: recibe los clics y el teclado,
        Esc la cierra a ella sola y pulsar en ella no cierra la ficha de debajo.
      */}
      <AlertDialog.Root open={!!pending} onOpenChange={(open) => !open && answer(false)}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-xs animate-in fade-in-0" />
          <AlertDialog.Content
            ref={dialogRef}
            onOpenAutoFocus={(e) => {
              // El foco va al botón de aceptar, no al de cancelar.
              e.preventDefault()
              confirmButton.current?.focus()
            }}
            className="fixed top-1/2 left-1/2 z-[151] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-[22px] border border-[var(--rim)] bg-popover p-6 text-popover-foreground shadow-[var(--shadow-pop)]"
          >
            <AlertDialog.Title className="text-base font-semibold">{pending?.title ?? "Confirmar"}</AlertDialog.Title>
            <AlertDialog.Description className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
              {pending?.message}
            </AlertDialog.Description>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Cancel asChild>
                <Button type="button" variant="outline" onClick={() => answer(false)}>
                  {pending?.cancelLabel ?? "Cancelar"}
                </Button>
              </AlertDialog.Cancel>
              <Button
                ref={confirmButton}
                type="button"
                variant={pending?.destructive ? "destructive" : "default"}
                onClick={() => answer(true)}
              >
                {pending?.confirmLabel ?? "Aceptar"}
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </>,
    document.body,
  )
}
