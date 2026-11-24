"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { ArrowUpRight, HandCoins, RefreshCw } from "lucide-react"
import { gsap } from "gsap"
import { LoadError } from "@/components/load-error"
import { useUserRole } from "@/components/auth-guard"
import { CountUp } from "@/components/count-up"
import { notify } from "@/components/feedback"
import { cn } from "@/lib/utils"
import { prefersReducedMotion } from "@/lib/motion"
import { fetchProductList } from "@/lib/api"
import { calculateGrossProfit, calculateSaleTax } from "@/lib/sale-tax"
import { Donut, Legend, LineChart } from "@/components/money/charts"
import { api, currentMonth, debtLeft, eur2, MONTH_NAMES, MONTHS, pct, PN_INCLUDES_LABELS, type FinanceOverview, type PnIncludes, type Snapshot, type WealthOverview } from "@/lib/money-api"

type Product = Parameters<typeof calculateSaleTax>[0] & { status?: string; sellDate?: string | null; purchaseDate?: string | null }

export function HomePage() {
  const role = useUserRole()
  const [wealth, setWealth] = useState<WealthOverview | null>(null)
  const [finance, setFinance] = useState<FinanceOverview | null>(null)
  const [products, setProducts] = useState<Product[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [range, setRange] = useState<"meses" | "años">("meses")
  const rootRef = useRef<HTMLDivElement>(null)
  const animated = useRef(false)
  const month = currentMonth()

  const load = useCallback(() => {
    Promise.all([api<WealthOverview>("/wealth"), api<FinanceOverview>(`/finance?month=${month}`), fetchProductList()])
      .then(([w, f, p]) => {
        setWealth(w)
        setFinance(f)
        setProducts(p as Product[])
        setError(null)
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "No se ha podido cargar el resumen."))
  }, [month])
  useEffect(() => {
    if (role === "admin") load()
  }, [role, load])

  useEffect(() => {
    if (animated.current || !wealth || !rootRef.current || prefersReducedMotion()) return
    animated.current = true
    gsap.from(rootRef.current.querySelectorAll("[data-anim]"), { opacity: 0, y: 12, duration: 0.45, stagger: 0.05, ease: "power3.out", clearProps: "transform,opacity" })
  }, [wealth])

  // Beneficio del negocio en el mes actual (neto si hay tributación, si no bruto).
  const businessProfit = useMemo(() => {
    let total = 0
    for (const p of products ?? []) {
      if (!["VENDIDO", "PENDIENTE", "ENVIO"].includes(p.status ?? "") || p.sellPrice == null) continue
      const d = (p.sellDate || p.purchaseDate || "").slice(0, 7)
      if (d !== month) continue
      total += calculateSaleTax(p)?.netProfit ?? calculateGrossProfit(p)
    }
    return total
  }, [products, month])

  // Evolución: último valor de cada mes (o de cada año) a partir de las fotos guardadas.
  const series = useMemo(() => {
    const byKey = new Map<string, number>()
    for (const s of wealth?.snapshots ?? []) byKey.set(range === "años" ? s.date.slice(0, 4) : s.date.slice(0, 7), s.netWorth)
    if (wealth) byKey.set(range === "años" ? month.slice(0, 4) : month, wealth.netWorth)
    const keys = [...byKey.keys()].sort()
    const label = (k: string) => (range === "años" ? k : `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}`)
    return { values: keys.map((k) => Math.round(byKey.get(k)!)), labels: keys.map(label) }
  }, [wealth, range, month])

  // Por año: la última foto de cada año; el año en curso, el patrimonio de hoy.
  const years = useMemo(() => {
    const byYear = new Map<number, [number, Snapshot | undefined]>()
    for (const s of wealth?.snapshots ?? []) byYear.set(Number(s.date.slice(0, 4)), [s.netWorth, s])
    if (wealth) byYear.set(Number(month.slice(0, 4)), [wealth.netWorth, undefined])
    return [...byYear].map(([y, [v, snap]]) => [y, v, snap] as const).sort((a, b) => b[0] - a[0])
  }, [wealth, month])

  const [yearBusy, setYearBusy] = useState<number | "all" | null>(null)
  const setYearIncludes = async (year: number, includes: PnIncludes) => {
    setYearBusy(year)
    try {
      await api(`/wealth/years/${year}`, "PATCH", { includes })
      load()
    } catch (e) {
      notify(`No se ha podido recalcular ${year}.\n${e instanceof Error ? e.message : ""}`, "error")
    } finally {
      setYearBusy(null)
    }
  }
  const rebuildYears = async () => {
    setYearBusy("all")
    try {
      await api("/wealth/years/rebuild", "POST")
      notify("Años recalculados con el valor de las inversiones a 31/12.", "success")
      load()
    } catch (e) {
      notify(`No se ha podido recalcular.\n${e instanceof Error ? e.message : ""}`, "error")
    } finally {
      setYearBusy(null)
    }
  }

  if (role !== "admin") {
    return (
      <div className="glass rounded-[20px] p-6">
        <h1 className="text-xl font-bold">Inicio</h1>
        <p className="mt-2 text-sm text-muted-foreground">Ve a <Link href="/erp-negocio" className="text-primary hover:underline">Negocio</Link> para ver el inventario y el resumen.</p>
      </div>
    )
  }

  const b = wealth?.breakdown
  const liquid = b ? b.banco + b.efectivo : 0
  const business = b ? b.stock + b.entradas + b.cobros : 0
  const cats = finance?.categories ?? []
  const block = (id: string) => cats.find((c) => c.id === id)?.block
  const income = (finance?.entries ?? []).filter((e) => block(e.categoryId) === "INGRESOS").reduce((s, e) => s + e.amount, 0)
  const expense = (finance?.entries ?? []).filter((e) => block(e.categoryId) && block(e.categoryId) !== "INGRESOS").reduce((s, e) => s + e.amount, 0)
  const portfolio = wealth?.portfolio ?? { value: 0, invested: 0 }
  const debts = (finance?.debts ?? []).filter((d) => debtLeft(d) > 0)
  const prevYear = years.find(([y]) => y === Number(month.slice(0, 4)) - 1)?.[1]
  const yoy = wealth && prevYear ? ((wealth.netWorth - prevYear) / Math.abs(prevYear)) * 100 : null

  const parts = b
    ? [
        { label: "Bancos y huchas", value: b.banco, color: "#3fc1bd" },
        { label: "Efectivo", value: b.efectivo, color: "#4ade80" },
        { label: "Inversiones", value: b.inversiones, color: "#a78bfa" },
        { label: "Stock del negocio", value: b.stock, color: "#7dd3fc" },
        { label: "Entradas", value: b.entradas, color: "#f472b6" },
        { label: "Cobros pendientes", value: b.cobros, color: "#fbbf24" },
        { label: "Te deben", value: b.teDeben, color: "#fb923c" },
        { label: "Otros bienes", value: b.otros, color: "#94a3b8" },
      ].filter((p) => p.value > 0)
    : []

  return (
    <div ref={rootRef} className="flex flex-col gap-5">
      {error && <LoadError message={error} onRetry={load} />}

      <div>
        <h1 className="text-2xl font-extrabold">Inicio</h1>
        <p className="mt-1 text-sm text-muted-foreground">Tu patrimonio de un vistazo: cuentas, inversiones y negocio.</p>
      </div>

      <section data-anim className="grid gap-4 rounded-[24px] bg-linear-to-br from-[oklch(0.76_0.11_190)] to-[oklch(0.55_0.09_200)] px-6 py-5 text-primary-foreground sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-foreground/75">Patrimonio neto</span>
          <div className="font-display text-4xl font-extrabold tabular-nums sm:text-5xl">{wealth ? <CountUp value={wealth.netWorth} format={(n) => eur2(n)} /> : "—"}</div>
          {yoy !== null && <span className="text-sm text-primary-foreground/80">{pct(yoy)} respecto al cierre de {Number(month.slice(0, 4)) - 1}</span>}
        </div>
        <div className="grid grid-cols-3 gap-4 text-sm">
          {[["Líquido", liquid], ["Invertido", b?.inversiones ?? 0], ["Negocio", business]].map(([l, v]) => (
            <div key={l as string}>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-primary-foreground/70">{l}</span>
              <b className="tabular-nums">{eur2(v as number)}</b>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { l: `Ahorro de ${MONTH_NAMES[Number(month.slice(5)) - 1]}`, v: income - expense, s: `${eur2(income)} entran · ${eur2(expense)} salen`, href: "/finanzas", tone: true },
          { l: "Negocio este mes", v: businessProfit, s: "Beneficio de las ventas", href: "/erp-negocio", tone: true },
          { l: "Inversiones", v: portfolio.value, s: portfolio.invested ? `${pct(((portfolio.value - portfolio.invested) / portfolio.invested) * 100)} sobre lo invertido` : "Sin inversiones aún", href: "/inversiones" },
          { l: "Deudas", v: (b?.teDeben ?? 0) - (b?.debes ?? 0), s: `Debes ${eur2(b?.debes ?? 0)} · te deben ${eur2(b?.teDeben ?? 0)}`, href: "/finanzas#deudas", tone: true },
        ].map((k) => (
          <Link key={k.l} href={k.href} data-anim className="glass group grid gap-1 rounded-[20px] px-5 py-4 transition-colors hover:border-primary/40">
            <span className="flex items-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{k.l}<ArrowUpRight className="ml-auto size-3.5 opacity-0 transition-opacity group-hover:opacity-100" /></span>
            <span className={cn("font-display text-2xl font-extrabold tabular-nums", k.tone && k.v < 0 && "text-red-400")}>{eur2(k.v)}</span>
            <span className="truncate text-xs text-muted-foreground">{k.s}</span>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section data-anim className="glass min-w-0 rounded-[20px] px-5 py-4">
          <header className="mb-2 flex items-center gap-2">
            <h2 className="text-[15px] font-bold">Evolución del patrimonio</h2>
            <div className="ml-auto flex rounded-full border border-border p-0.5 text-xs">
              {(["meses", "años"] as const).map((r) => (
                <button key={r} type="button" onClick={() => setRange(r)} className={cn("rounded-full px-3 py-1 font-semibold capitalize", range === r ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{r}</button>
              ))}
            </div>
          </header>
          <LineChart key={range} values={series.values} labels={series.labels} label={`Patrimonio por ${range}`} />
        </section>
        <section data-anim className="glass min-w-0 rounded-[20px] px-5 py-4">
          <h2 className="mb-3 text-[15px] font-bold">Dónde está</h2>
          {parts.length ? (
            <div className="flex flex-wrap items-center gap-5">
              <Donut parts={parts} size={140} />
              <Legend parts={parts} />
            </div>
          ) : (
            <p className="py-6 text-sm text-muted-foreground">Importa tu Excel en Finanzas para ver el reparto.</p>
          )}
          {(b?.debes ?? 0) > 0 && <p className="mt-3 text-xs text-muted-foreground">Ya descontado lo que debes: {eur2(b!.debes)}.</p>}
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section data-anim className="glass rounded-[20px] px-5 py-4">
          <header className="mb-2 flex items-center gap-2">
            <HandCoins className="size-4 text-primary" />
            <h2 className="text-[15px] font-bold">Deudas pendientes</h2>
            <Link href="/finanzas#deudas" className="ml-auto text-xs font-semibold text-primary hover:underline">Gestionar</Link>
          </header>
          {debts.length === 0 && <p className="py-3 text-sm text-muted-foreground">No hay deudas pendientes.</p>}
          {debts.map((d) => {
            const left = debtLeft(d)
            return (
              <div key={d.id} className="grid gap-1.5 border-b border-border py-2.5 last:border-0">
                <div className="flex items-center gap-2 text-[13.5px]">
                  <span className="truncate">{d.person}</span>
                  <span className={cn("text-[11px] font-bold", d.direction === "DEBO" ? "text-orange-300" : "text-sky-300")}>{d.direction === "DEBO" ? "le debes" : "te debe"}</span>
                  <b className="ml-auto tabular-nums">{eur2(left)}</b>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", d.direction === "DEBO" ? "bg-amber-400" : "bg-primary")} style={{ width: `${((d.total - left) / d.total) * 100}%` }} /></div>
              </div>
            )
          })}
        </section>
        <section data-anim className="glass rounded-[20px] px-5 py-4">
          <header className="mb-2 flex items-center gap-2">
            <h2 className="text-[15px] font-bold">Patrimonio por año</h2>
            <button type="button" onClick={rebuildYears} disabled={yearBusy !== null} className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline disabled:opacity-50" title="Vuelve a calcular el valor de tus inversiones a 31/12 de cada año">
              <RefreshCw className={cn("size-3.5", yearBusy === "all" && "animate-spin")} /> Recalcular
            </button>
          </header>
          {years.length === 0 && <p className="py-3 text-sm text-muted-foreground">Sin datos todavía.</p>}
          {years.map(([y, v, snap], i) => {
            const prev = years[i + 1]?.[1]
            const diff = prev !== undefined ? v - prev : null
            const pn = snap?.source === "importada" ? snap.breakdown?.pnOriginal : undefined
            const includes = snap?.breakdown?.includes ?? "NADA"
            return (
              <div key={y} className="grid gap-1 border-b border-border py-2 text-[13.5px] last:border-0">
                <div className="flex items-center gap-3">
                  <span className="w-12 font-semibold tabular-nums">{y}</span>
                  <b className={cn("tabular-nums", yearBusy === y && "opacity-50")}>{eur2(v)}</b>
                  {diff !== null && <span className={cn("ml-auto text-xs tabular-nums", diff >= 0 ? "text-emerald-400" : "text-red-400")}>{diff >= 0 ? "+" : ""}{eur2(diff)}</span>}
                </div>
                {pn !== undefined && snap && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-15 text-[11.5px] text-muted-foreground">
                    <span className="tabular-nums">
                      Hoja PN {eur2(pn)}
                      {includes !== "VALOR" && (snap.portfolio ?? 0) > 0 && <> · inversiones a 31/12 {eur2(snap.portfolio ?? 0)}{includes === "COSTE" && <> (invertido {eur2(snap.invested ?? 0)})</>}</>}
                    </span>
                    <select
                      aria-label={`Qué incluía la hoja PN en ${y}`}
                      value={includes}
                      disabled={yearBusy !== null}
                      onChange={(e) => void setYearIncludes(y, e.target.value as PnIncludes)}
                      className="ml-auto h-7 rounded-lg border border-input bg-background px-2 text-[11.5px] text-foreground"
                    >
                      {(Object.keys(PN_INCLUDES_LABELS) as PnIncludes[]).map((k) => <option key={k} value={k}>{PN_INCLUDES_LABELS[k]}</option>)}
                    </select>
                    {snap.breakdown?.missingPrices?.length ? <span className="w-full text-amber-300/90">Sin cierre de {snap.breakdown.missingPrices.join(", ")}: se usa el precio de tu última operación.</span> : null}
                  </div>
                )}
              </div>
            )
          })}
        </section>
      </div>
    </div>
  )
}
