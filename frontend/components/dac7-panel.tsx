"use client"

import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { ShieldCheck } from "lucide-react"
import { gsap } from "gsap"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { prefersReducedMotion } from "@/lib/motion"

/* eslint-disable @typescript-eslint/no-explicit-any -- los productos llegan sin tipar desde la API */

const MAX_SALES = 30
const MAX_AMOUNT = 2000
const SOLD = ["VENDIDO", "PENDIENTE", "ENVIO"]
const eur = (n: number) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n)

/**
 * DAC7: cada plataforma informa a Hacienda si en el año llegas a 30 ventas o
 * a 2.000 € en ella. Se cuentan por separado; el efectivo no es una plataforma.
 */
export function Dac7Panel({ products }: { products: any[] }) {
  const year = new Date().getFullYear()
  const [filter, setFilter] = useState("Todas")
  const bodyRef = useRef<HTMLDivElement>(null)

  const rows = useMemo(() => {
    const byPlatform = new Map<string, { count: number; amount: number }>()
    for (const p of products) {
      const platform = String(p.sellPlatform ?? "").trim()
      if (!platform || platform.toLowerCase() === "efectivo") continue
      if (!SOLD.includes(p.status) || p.sellPrice == null) continue
      const date = p.accrualDate || p.sellDate
      if (!date || new Date(date).getFullYear() !== year) continue
      const row = byPlatform.get(platform) ?? { count: 0, amount: 0 }
      row.count += 1
      row.amount += Number(p.sellPrice) || 0
      byPlatform.set(platform, row)
    }
    return [...byPlatform.entries()]
      .map(([platform, r]) => ({ platform, ...r }))
      .sort((a, b) => Math.max(b.count / MAX_SALES, b.amount / MAX_AMOUNT) - Math.max(a.count / MAX_SALES, a.amount / MAX_AMOUNT))
  }, [products, year])

  const visible = filter === "Todas" ? rows : rows.filter((r) => r.platform === filter)

  // Solo se rellenan las barras de este panel al cambiar de plataforma o de datos.
  useLayoutEffect(() => {
    if (!bodyRef.current || prefersReducedMotion()) return
    const fills = bodyRef.current.querySelectorAll("[data-fill]")
    const tween = gsap.from(fills, { scaleX: 0, transformOrigin: "0 50%", duration: 0.8, stagger: 0.04, ease: "power3.out" })
    return () => {
      tween.revert()
    }
  }, [filter, rows])

  // El porcentaje es el del límite más cercano (ventas o importe). Colores:
  // verde por debajo del 80 %, ámbar del 80 % al 99 % y rojo desde el 100 % (se informará).
  const status = (count: number, amount: number) => {
    const pct = Math.max(count / MAX_SALES, amount / MAX_AMOUNT) * 100
    const label = `${Math.floor(pct)} %`
    if (pct >= 100) return { label, cls: "border-red-400/40 text-red-400", title: "Se informará a Hacienda" }
    if (pct >= 80) return { label, cls: "border-amber-400/40 text-amber-400", title: "Cerca del límite" }
    return { label, cls: "border-emerald-400/40 text-emerald-400", title: "Por debajo del límite" }
  }
  const meter = (label: string, value: number, max: number, text: string) => {
    const pct = Math.min((value / max) * 100, 100)
    const tone = value >= max ? "from-red-500 to-red-400" : pct >= 80 ? "from-amber-500 to-amber-300" : "from-teal-600 to-primary"
    return (
      <div className="space-y-1.5">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{label}</span>
          <span className="font-semibold text-foreground tabular-nums">{text}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div data-fill className={cn("h-full rounded-full bg-linear-to-r", tone)} style={{ width: `${pct}%` }} />
        </div>
      </div>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 px-6 pt-6 pb-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-primary/10 p-2 text-primary">
            <ShieldCheck className="size-5" />
          </div>
          <div>
            <CardTitle className="text-base font-semibold">Límite fiscal (DAC7) · {year}</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Cada plataforma informa a Hacienda si llegas a {MAX_SALES} ventas o a {eur(MAX_AMOUNT)} en ella.
            </p>
          </div>
        </div>
        {rows.length > 1 && (
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-[190px] shrink-0" aria-label="Plataforma">
              <SelectValue placeholder="Plataforma" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Todas">Todas las plataformas</SelectItem>
              {rows.map((r) => (
                <SelectItem key={r.platform} value={r.platform}>
                  {r.platform}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </CardHeader>
      <CardContent ref={bodyRef} className="px-6 pb-6">
        {visible.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">Aún no hay ventas en plataformas este año.</p>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((r) => {
              const s = status(r.count, r.amount)
              return (
                <li key={r.platform} className="grid gap-3 py-3 md:grid-cols-[160px_1fr_1fr] md:items-center md:gap-6">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {r.platform}
                    <span title={s.title} className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums", s.cls)}>{s.label}</span>
                  </span>
                  {meter("Ventas", r.count, MAX_SALES, `${r.count} / ${MAX_SALES}`)}
                  {meter("Importe", r.amount, MAX_AMOUNT, `${eur(r.amount)} / ${eur(MAX_AMOUNT)}`)}
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
