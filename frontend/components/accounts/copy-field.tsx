"use client"

import { useState } from "react"
import { Check, Copy, Eye, EyeOff } from "lucide-react"
import { cn } from "@/lib/utils"
import { notify } from "@/components/feedback"
import { copyText, fetchSecret, type SecretField, type SecretKind } from "@/lib/accounts-api"

const iconBtn =
  "inline-grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

function CopyButton({ get, label }: { get: string | (() => Promise<string>); label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      aria-label={`Copiar ${label}`}
      title={`Copiar ${label}`}
      className={cn(iconBtn, done && "text-emerald-400")}
      onClick={async (e) => {
        e.stopPropagation()
        try {
          await copyText(get)
          setDone(true)
          setTimeout(() => setDone(false), 1200)
        } catch (err) {
          notify(`No se ha podido copiar.${err instanceof Error ? `\n${err.message}` : ""}`, "error")
        }
      }}
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  )
}

/** Valor visible con botón de copiar (correos, teléfonos, caducidades…). */
export function CopyField({ value, label, mono }: { value: string | null | undefined; label: string; mono?: boolean }) {
  if (!value) return <span className="text-muted-foreground">—</span>
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className={cn("truncate", mono && "tabular-nums")}>{value}</span>
      <CopyButton get={value} label={label} />
    </span>
  )
}

/**
 * Secreto (contraseña, tarjeta, CVV, PIN, PUK): oculto con ••••••. El ojo lo
 * pide al servidor y lo muestra; copiar lo copia sin mostrarlo.
 */
export function SecretFieldView({ kind, id, field, has, label }: { kind: SecretKind; id: string; field: SecretField; has: boolean; label: string }) {
  const [value, setValue] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  if (!has) return <span className="text-muted-foreground">—</span>

  const load = async () => {
    if (value !== null) return value
    const v = await fetchSecret(kind, id, field)
    return v
  }
  const toggle = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (value !== null) {
      setValue(null)
      return
    }
    setLoading(true)
    try {
      setValue(await load())
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se ha podido mostrar.", "error")
    } finally {
      setLoading(false)
    }
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className={cn("truncate tabular-nums", value === null && "tracking-[0.15em] text-muted-foreground")}>
        {value === null ? (loading ? "…" : "••••••") : value}
      </span>
      <button type="button" aria-label={value === null ? `Mostrar ${label}` : `Ocultar ${label}`} title={value === null ? "Mostrar" : "Ocultar"} className={iconBtn} onClick={toggle}>
        {value === null ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
      </button>
      <CopyButton get={value ?? (() => fetchSecret(kind, id, field))} label={label} />
    </span>
  )
}
