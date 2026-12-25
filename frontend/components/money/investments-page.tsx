"use client"

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, Pencil, Plus, RefreshCw, Search } from "lucide-react"
import { gsap } from "gsap"
import { Flip } from "gsap/Flip"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LoadError } from "@/components/load-error"
import { useUserRole } from "@/components/auth-guard"
import { notify, confirmAction } from "@/components/feedback"
import { CountUp } from "@/components/count-up"
import { cn } from "@/lib/utils"
import { prefersReducedMotion } from "@/lib/motion"
import { peek, sameData } from "@/lib/memory-cache"
import { useRememberedView } from "@/lib/use-remembered-view"
import { Donut, Legend, LineChart, Spark } from "@/components/money/charts"
import { FormModal, fieldLabel, fieldSelect } from "@/components/money/modal"
import {
  api,
  eur2,
  fetchInflation,
  fetchInvestments,
  INFLATION_KEY,
  INVESTMENTS_KEY,
  KIND_LABELS,
  pct,
  positionOf,
  inflationFactor,
  MONTH_NAMES,
  type Inflation,
  todayIso,
  type Asset,
  type InvestmentKind,
  type InvestmentTx,
  type PriceSource,
  type SearchResult,
} from "@/lib/money-api"

gsap.registerPlugin(Flip)

const COLORS = ["#3fc1bd", "#7dd3fc", "#a78bfa", "#fbbf24", "#f472b6", "#4ade80", "#fb923c"]
const BROKERS = ["MyInvestor", "Trade Republic", "Kraken Pro"]
const dateEs = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/")
const num = (v: string) => Number(v.replace(",", "."))
const UNITS = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 6 })
const units = (n: number) => UNITS.format(n)

/** Precio de un activo en una fecha: el último cierre conocido hasta ese día. */
function priceAt(a: Asset, date: string) {
  let p: number | null = null
  for (const [d, v] of a.history ?? []) {
    if (d > date) break
    p = v
  }
  return p
}

function ago(iso: string | null) {
  if (!iso) return "nunca"
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return "ahora mismo"
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 48) return `hace ${h} h`
  return `hace ${Math.round(h / 24)} días`
}

type Dialog = { kind: "asset"; item?: Asset } | { kind: "tx"; asset: Asset; item?: InvestmentTx }

export function InvestmentsPage() {
  const role = useUserRole()
  const [assets, setAssets] = useState<Asset[] | null>(() => peek(INVESTMENTS_KEY))
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [groupBy, setGroupBy] = useState<"broker" | "kind">("broker")
  const [inflation, setInflation] = useState<Inflation | null>(() => peek(INFLATION_KEY))
  const rootRef = useRef<HTMLDivElement>(null)
  const animated = useRef(assets !== null) // lo recordado aparece ya puesto, sin entrada
  const { waiting, settle } = useRememberedView(assets !== null)
  const lastLoad = useRef(0)

  const load = useCallback(() => {
    const n = ++lastLoad.current // solo cuenta la última petición
    fetchInvestments()
      .then((d) => {
        if (n !== lastLoad.current) return
        setAssets((v) => (sameData(v, d) ? v : d))
        setError(null)
        settle()
      })
      .catch((e: unknown) => {
        if (n !== lastLoad.current) return
        if (settle()) setAssets(null) // sin datos actuales no se queda lo recordado
        setError(e instanceof Error ? e.message : "No se han podido cargar las inversiones.")
      })
  }, [settle])
  useEffect(() => {
    if (role === "admin") load()
  }, [role, load])
  // IPCA de España para la ganancia real. Si no llega, simplemente no se muestra.
  useEffect(() => {
    if (role === "admin") fetchInflation().then((d) => setInflation((v) => (sameData(v, d) ? v : d))).catch(() => setInflation(null))
  }, [role])
  const factor = useMemo(() => inflationFactor(inflation), [inflation])

  useEffect(() => {
    if (animated.current || !assets || !rootRef.current || prefersReducedMotion()) return
    animated.current = true
    gsap.from(rootRef.current.querySelectorAll("[data-anim]"), { opacity: 0, y: 12, duration: 0.45, stagger: 0.05, ease: "power3.out", clearProps: "transform,opacity" })
  }, [assets])

  const rows = useMemo(
    () =>
      (assets ?? [])
        .filter((a) => !a.archived)
        .map((a) => {
          const pos = positionOf(a.txs)
          const price = a.lastPrice ?? 0
          const value = pos.units * price
          const day = a.prevClose && a.lastPrice ? (a.lastPrice - a.prevClose) * pos.units : 0
          const dayPct = a.prevClose && a.lastPrice ? ((a.lastPrice - a.prevClose) / a.prevClose) * 100 : 0
          // Coste en euros de hoy: cada compra ajustada por la inflación desde su mes.
          const realCost = factor ? positionOf(a.txs, undefined, factor).cost : null
          return { a, ...pos, realCost, price, value, gain: value - pos.cost, gainPct: pos.cost ? ((value - pos.cost) / pos.cost) * 100 : 0, day, dayPct }
        })
        // De más a menos valor actual (unidades × precio de hoy); a igual valor, por lo invertido y luego por nombre.
        .sort((x, y) => y.value - x.value || y.cost - x.cost || x.a.name.localeCompare(y.a.name, "es")),
    [assets, factor],
  )

  // Cuando cambia el orden, cada fila se desliza suavemente desde su sitio anterior.
  const listRef = useRef<HTMLDivElement>(null)
  const flipState = useRef<Flip.FlipState | null>(null)
  const order = rows.map((r) => r.a.id).join(",")
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const targets = list.querySelectorAll("[data-flip-id]")
    if (flipState.current && !prefersReducedMotion()) {
      Flip.from(flipState.current, { targets, duration: 0.6, ease: "power3.inOut", absolute: false, onEnter: (els) => gsap.fromTo(els, { opacity: 0 }, { opacity: 1, duration: 0.4 }) })
    }
    flipState.current = Flip.getState(targets)
  }, [order])

  // Evolución de la cartera: cierres semanales × unidades que tenías ese día.
  const evolution = useMemo(() => {
    const list = (assets ?? []).filter((a) => !a.archived)
    const dates = [...new Set(list.flatMap((a) => (a.history ?? []).map(([d]) => d)))].sort()
    const first = list.flatMap((a) => a.txs.map((t) => t.date.slice(0, 10))).sort()[0]
    const points = dates
      .filter((d) => first && d >= first)
      .map((d) => ({ d, v: list.reduce((s, a) => s + positionOf(a.txs, d).units * (priceAt(a, d) ?? 0), 0) }))
    const total = rows.reduce((s, r) => s + r.value, 0)
    if (total > 0) points.push({ d: todayIso(), v: total })
    return points
  }, [assets, rows])

  if (role !== "admin") return <div className="glass rounded-[20px] p-6 text-sm text-muted-foreground">Este apartado solo está disponible para el administrador.</div>

  const value = rows.reduce((s, r) => s + r.value, 0)
  const invested = rows.reduce((s, r) => s + r.cost, 0)
  const gain = value - invested
  const realInvested = factor ? rows.reduce((s, r) => s + (r.realCost ?? r.cost), 0) : null
  const realGain = realInvested !== null ? value - realInvested : null
  const lastCpi = inflation?.series.at(-1)?.[0]
  const realTitle = realInvested !== null && lastCpi
    ? `Entre paréntesis, la ganancia real: descontando la inflación (IPCA de España, Eurostat, último dato ${MONTH_NAMES[Number(lastCpi.slice(5)) - 1]} ${lastCpi.slice(0, 4)}). Lo invertido equivale hoy a ${eur2(realInvested)}.`
    : undefined
  const day = rows.reduce((s, r) => s + r.day, 0)
  const lastUpdate = (assets ?? []).map((a) => a.lastPriceAt).filter(Boolean).sort().pop() ?? null
  const withErrors = rows.filter((r) => r.a.priceError)

  const groups = new Map<string, number>()
  for (const r of rows) {
    const k = groupBy === "broker" ? r.a.broker : KIND_LABELS[r.a.kind]
    groups.set(k, (groups.get(k) ?? 0) + r.value)
  }
  const parts = [...groups].sort((a, b) => b[1] - a[1]).map(([label, v], i) => ({ label, value: v, color: COLORS[i % COLORS.length] }))

  const refresh = async () => {
    setRefreshing(true)
    try {
      const r = await api<{ updated: number; total: number }>("/investments/refresh", "POST")
      notify(r.updated === r.total ? "Precios actualizados." : `Actualizados ${r.updated} de ${r.total}. Revisa los avisos.`, r.updated === r.total ? "success" : "error")
      load()
    } catch (e) {
      notify(`No se han podido actualizar.\n${e instanceof Error ? e.message : ""}`, "error")
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div ref={rootRef} inert={waiting} className="flex flex-col gap-5">
      {error && <LoadError message={error} onRetry={load} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Inversiones</h1>
          <p className="mt-1 text-sm text-muted-foreground">Fondos, ETFs y cripto con precios automáticos · precios {ago(lastUpdate)}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="h-9 gap-2 rounded-full" onClick={refresh} disabled={refreshing || !rows.length}>
            <RefreshCw className={cn("size-4", refreshing && "animate-spin")} /> {refreshing ? "Actualizando…" : "Actualizar"}
          </Button>
          <Button className="h-9 gap-2 rounded-full" onClick={() => setDialog({ kind: "asset" })}>
            <Plus className="size-4" /> Añadir activo
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div data-anim className="glass grid gap-1 rounded-[20px] border-transparent bg-linear-to-br from-[oklch(0.76_0.11_190)] to-[oklch(0.62_0.1_195)] px-5 py-4 text-primary-foreground">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-foreground/75">Valor de la cartera</span>
          <CountUp value={value} format={(n) => eur2(n)} className="font-display text-2xl font-extrabold tabular-nums" />
          <span className="text-xs text-primary-foreground/75">{rows.length} activos</span>
        </div>
        {[
          { l: "Invertido", v: eur2(invested), s: "Coste de lo que tienes" },
          {
            l: "Ganancia",
            v: eur2(gain),
            s: invested ? pct((gain / invested) * 100) : "—",
            tone: gain,
            real: realGain !== null && realInvested ? { v: eur2(realGain), s: pct((realGain / realInvested) * 100), tone: realGain } : undefined,
            title: realTitle,
          },
          { l: "Hoy", v: eur2(day), s: value - day ? pct((day / (value - day)) * 100) : "—", tone: day },
        ].map((k) => (
          <div key={k.l} data-anim className="glass grid gap-1 rounded-[20px] px-5 py-4" title={"title" in k ? k.title : undefined}>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{k.l}{"real" in k && k.real ? <span className="font-normal normal-case tracking-normal"> · (real)</span> : null}</span>
            <span className="flex flex-wrap items-baseline gap-x-1.5">
              <span className={cn("font-display text-2xl font-extrabold tabular-nums", k.tone !== undefined && (k.tone >= 0 ? "text-emerald-400" : "text-red-400"))}>{k.v}</span>
              {"real" in k && k.real && <span className={cn("text-sm font-bold tabular-nums", k.real.tone >= 0 ? "text-emerald-400" : "text-red-400")}>({k.real.v})</span>}
            </span>
            <span className={cn("text-xs", k.tone !== undefined ? (k.tone >= 0 ? "text-emerald-400/80" : "text-red-400/80") : "text-muted-foreground")}>
              {k.s}
              {"real" in k && k.real && <span className={k.real.tone >= 0 ? "text-emerald-400/80" : "text-red-400/80"}> ({k.real.s})</span>}
            </span>
          </div>
        ))}
      </div>

      {realTitle && <p className="-mt-2 text-xs text-muted-foreground">{realTitle}</p>}

      {withErrors.length > 0 && (
        <div className="flex items-start gap-2 rounded-2xl border border-amber-300/30 bg-amber-300/5 px-4 py-3 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>No se ha podido actualizar el precio de {withErrors.map((r) => r.a.name).join(", ")}. Se usa el último conocido. Revisa el símbolo en el activo.</span>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section data-anim className="glass min-w-0 rounded-[20px] px-5 py-4">
          <h2 className="mb-2 text-[15px] font-bold">Evolución de la cartera</h2>
          <LineChart values={evolution.map((p) => Math.round(p.v))} labels={evolution.map((p) => dateEs(p.d).slice(0, 5))} label="Valor de la cartera por semana" />
        </section>
        <section data-anim className="glass min-w-0 rounded-[20px] px-5 py-4">
          <header className="mb-3 flex items-center gap-2">
            <h2 className="text-[15px] font-bold">Reparto</h2>
            <div className="ml-auto flex rounded-full border border-border p-0.5 text-xs">
              {(["broker", "kind"] as const).map((g) => (
                <button key={g} type="button" onClick={() => setGroupBy(g)} className={cn("rounded-full px-3 py-1 font-semibold", groupBy === g ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{g === "broker" ? "Bróker" : "Tipo"}</button>
              ))}
            </div>
          </header>
          {parts.length ? (
            <div className="flex flex-wrap items-center gap-5">
              <Donut parts={parts} size={140} />
              <Legend parts={parts} />
            </div>
          ) : (
            <p className="py-6 text-sm text-muted-foreground">Añade tu primer activo y una compra para ver el reparto.</p>
          )}
        </section>
      </div>

      <section data-anim className="glass overflow-hidden rounded-[20px]">
        <h2 className="border-b border-border px-5 py-3 text-[15px] font-bold">Posiciones</h2>
        {assets && !rows.length && <p className="px-5 py-4 text-sm text-muted-foreground">Sin activos todavía. Pulsa «Añadir activo»: para fondos y ETFs busca por ISIN; para cripto usa el par de Kraken (BTCEUR, ETHEUR…).</p>}
        <div ref={listRef}>
        {rows.map((r) => (
          <div key={r.a.id} data-flip-id={r.a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-border px-5 py-3 last:border-0 md:grid-cols-[minmax(0,2fr)_100px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
            <button type="button" onClick={() => setDialog({ kind: "asset", item: r.a })} className="min-w-0 text-left" title="Editar activo y operaciones">
              <span className="block truncate text-[13.5px] font-semibold hover:underline">{r.a.name}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{r.a.broker} · {KIND_LABELS[r.a.kind]} · {units(r.units)} uds.{r.a.priceError ? " · ⚠ precio sin actualizar" : ""}</span>
            </button>
            <span className="hidden md:block"><Spark values={(r.a.history ?? []).map(([, v]) => v)} /></span>
            <span className="hidden text-right text-[13px] tabular-nums md:block">{r.price ? eur2(r.price) : "—"}<span className={cn("block text-[11px]", r.dayPct >= 0 ? "text-emerald-400" : "text-red-400")}>{r.dayPct ? pct(r.dayPct) + " hoy" : ""}</span></span>
            <span className="text-right text-[13.5px] font-bold tabular-nums md:order-none">{eur2(r.value)}<span className="block text-[11px] font-normal text-muted-foreground md:hidden">{r.cost ? <span className={r.gain >= 0 ? "text-emerald-400" : "text-red-400"}>{pct(r.gainPct)}</span> : null}</span></span>
            <span className={cn("hidden text-right text-[13px] tabular-nums md:block", r.gain >= 0 ? "text-emerald-400" : "text-red-400")}>{eur2(r.gain)}<span className="block text-[11px]">{r.cost ? pct(r.gainPct) : ""}</span></span>
            <Button size="sm" variant="outline" className="col-span-2 h-8 justify-self-start rounded-full md:col-span-1 md:justify-self-end" onClick={() => setDialog({ kind: "tx", asset: r.a })}><Plus className="size-3.5" /> Operación</Button>
          </div>
        ))}
        </div>
      </section>

      {dialog && <InvestmentDialog dialog={dialog} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load() }} onEditTx={(asset, item) => setDialog({ kind: "tx", asset, item })} />}
    </div>
  )
}

function InvestmentDialog({ dialog, onClose, onSaved, onEditTx }: { dialog: Dialog; onClose: () => void; onSaved: () => void; onEditTx: (a: Asset, t: InvestmentTx) => void }) {
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<SearchResult[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [f, setF] = useState<Record<string, string>>((): Record<string, string> => {
    if (dialog.kind === "asset") {
      const a = dialog.item
      return { name: a?.name ?? "", broker: a?.broker ?? "MyInvestor", kind: a?.kind ?? "FONDO", isin: a?.isin ?? "", priceSource: a?.priceSource ?? "YAHOO", quoteSymbol: a?.quoteSymbol ?? "", lastPrice: a?.priceSource === "MANUAL" && a.lastPrice != null ? String(a.lastPrice) : "" }
    }
    const t = dialog.item
    return { type: t?.type ?? "COMPRA", date: t?.date.slice(0, 10) ?? todayIso(), amount: t ? String(Math.round(t.units * t.price * 100) / 100) : "", price: t ? String(t.price) : dialog.asset.lastPrice ? String(dialog.asset.lastPrice) : "", fee: t ? String(t.fee) : "", note: t?.note ?? "" }
  })
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((v) => ({ ...v, [k]: e.target.value }))

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try {
      await fn()
      notify(ok, "success")
      onSaved()
    } catch (e) {
      notify(`No se ha guardado.\n${e instanceof Error ? e.message : ""}`, "error")
    } finally {
      setBusy(false)
    }
  }

  const search = async () => {
    const q = (f.isin || f.name).trim()
    if (!q) return notify("Escribe el ISIN o el nombre para buscar.", "error")
    setSearching(true)
    try {
      setResults(await api<SearchResult[]>(`/investments/search?q=${encodeURIComponent(q)}`))
    } catch (e) {
      notify(`No se ha podido buscar.\n${e instanceof Error ? e.message : ""}`, "error")
    } finally {
      setSearching(false)
    }
  }

  if (dialog.kind === "asset") {
    const item = dialog.item
    const submit = () => {
      const body = {
        name: f.name,
        broker: f.broker,
        kind: f.kind,
        isin: f.isin.trim() || null,
        priceSource: f.priceSource,
        quoteSymbol: f.priceSource === "MANUAL" ? null : f.quoteSymbol.trim() || null,
        ...(f.priceSource === "MANUAL" && { lastPrice: f.lastPrice ? num(f.lastPrice) : null }),
      }
      if (body.priceSource !== "MANUAL" && !body.quoteSymbol) return notify("Indica el símbolo del precio o elige precio manual.", "error")
      return run(() => (item ? api(`/investments/assets/${item.id}`, "PATCH", body) : api("/investments/assets", "POST", body)), "Activo guardado.")
    }
    const remove = item
      ? async () => {
          if (!(await confirmAction({ title: "Borrar activo", message: `Se borrará ${item.name} con todas sus operaciones.`, confirmLabel: "Borrar", destructive: true }))) return
          await run(() => api(`/investments/assets/${item.id}`, "DELETE"), "Activo borrado.")
        }
      : undefined
    return (
      <FormModal title={item ? "Editar activo" : "Nuevo activo"} onClose={onClose} onSubmit={submit} busy={busy} onDelete={remove}>
        <div>
          <label htmlFor="i-name" className={fieldLabel}>Nombre</label>
          <Input id="i-name" required value={f.name} onChange={set("name")} placeholder="Vanguard Global Stock, Bitcoin…" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="i-broker" className={fieldLabel}>Bróker</label>
            <Input id="i-broker" list="i-brokers" required value={f.broker} onChange={set("broker")} />
            <datalist id="i-brokers">{BROKERS.map((b) => <option key={b} value={b} />)}</datalist>
          </div>
          <div>
            <label htmlFor="i-kind" className={fieldLabel}>Tipo</label>
            <select id="i-kind" className={fieldSelect} value={f.kind} onChange={(e) => setF((v) => ({ ...v, kind: e.target.value, priceSource: e.target.value === "CRIPTO" ? "KRAKEN" : v.priceSource === "KRAKEN" ? "YAHOO" : v.priceSource }))}>
              {(Object.keys(KIND_LABELS) as InvestmentKind[]).map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="i-src" className={fieldLabel}>Precio desde</label>
            <select id="i-src" className={fieldSelect} value={f.priceSource} onChange={set("priceSource")}>
              {(["YAHOO", "KRAKEN", "MANUAL"] as PriceSource[]).map((s) => <option key={s} value={s}>{s === "YAHOO" ? "Yahoo (fondos, ETFs)" : s === "KRAKEN" ? "Kraken (cripto)" : "Manual"}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="i-isin" className={fieldLabel}>ISIN (opcional)</label>
            <Input id="i-isin" value={f.isin} onChange={set("isin")} placeholder="IE00…" />
          </div>
        </div>
        {f.priceSource === "MANUAL" ? (
          <div>
            <label htmlFor="i-price" className={fieldLabel}>Precio actual (€)</label>
            <Input id="i-price" inputMode="decimal" value={f.lastPrice} onChange={set("lastPrice")} />
          </div>
        ) : (
          <div>
            <label htmlFor="i-sym" className={fieldLabel}>{f.priceSource === "KRAKEN" ? "Par de Kraken" : "Símbolo en Yahoo"}</label>
            <div className="flex gap-2">
              <Input id="i-sym" value={f.quoteSymbol} onChange={set("quoteSymbol")} placeholder={f.priceSource === "KRAKEN" ? "BTCEUR, ETHEUR…" : "Búscalo con la lupa"} />
              {f.priceSource === "YAHOO" && (
                <Button type="button" variant="outline" size="icon" className="shrink-0 rounded-xl" onClick={search} disabled={searching} aria-label="Buscar símbolo por ISIN o nombre">
                  <Search className="size-4" />
                </Button>
              )}
            </div>
            {results && (
              <div className="mt-2 grid max-h-44 gap-1 overflow-y-auto rounded-xl border border-border p-1">
                {results.length === 0 && <p className="p-2 text-xs text-muted-foreground">Sin resultados. Prueba con el nombre o con otro ISIN.</p>}
                {results.map((r) => (
                  <button key={r.symbol} type="button" onClick={() => { setF((v) => ({ ...v, quoteSymbol: r.symbol, name: v.name || r.name })); setResults(null) }} className="rounded-lg px-2 py-1.5 text-left text-xs hover:bg-accent">
                    <b>{r.symbol}</b> · {r.name}<span className="text-muted-foreground"> · {r.exchange} · {r.type}</span>
                  </button>
                ))}
              </div>
            )}
            <p className="mt-1 text-[11px] text-muted-foreground">Si cotiza en dólares u otra moneda, el precio se pasa a euros automáticamente. Al guardar se descarga el precio y el último año de cierres.</p>
          </div>
        )}
        {item && (
          <div className="grid gap-1 rounded-xl border border-border p-3 text-xs">
            <span className="font-semibold text-muted-foreground">Operaciones</span>
            {item.txs.length === 0 && <span className="text-muted-foreground">Ninguna todavía.</span>}
            {item.txs.map((t) => (
              <button key={t.id} type="button" onClick={() => onEditTx(item, t)} className="flex items-center gap-2 rounded-md px-1 py-0.5 text-left hover:bg-accent">
                <span className="tabular-nums">{dateEs(t.date)}</span>
                <b className={t.type === "COMPRA" ? "text-emerald-400" : "text-orange-300"}>{t.type === "COMPRA" ? "Compra" : "Venta"}</b>
                <span className="tabular-nums">{units(t.units)} × {eur2(t.price)}</span>
                <Pencil className="ml-auto size-3 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}
      </FormModal>
    )
  }

  const { asset, item } = dialog
  const amount = num(f.amount || "0")
  const price = num(f.price || "0")
  // Unidades = cantidad ÷ precio. Si al editar no cambias ni la cantidad ni el precio, se conservan las de antes.
  const unchanged = item && f.amount === String(Math.round(item.units * item.price * 100) / 100) && price === item.price
  const computedUnits = unchanged ? item.units : price > 0 ? Math.round((amount / price) * 1e8) / 1e8 : 0
  const submit = () => {
    if (!(amount > 0)) return notify("Indica la cantidad en euros.", "error")
    if (!(price > 0)) return notify("Indica el precio por unidad.", "error")
    const body = { type: f.type, date: f.date, units: computedUnits, price, fee: f.fee ? num(f.fee) : 0, note: f.note || null }
    return run(() => (item ? api(`/investments/txs/${item.id}`, "PATCH", body) : api(`/investments/assets/${asset.id}/txs`, "POST", body)), "Operación guardada.")
  }
  const remove = item
    ? async () => {
        if (!(await confirmAction({ title: "Borrar operación", message: "Se borrará esta operación.", confirmLabel: "Borrar", destructive: true }))) return
        await run(() => api(`/investments/txs/${item.id}`, "DELETE"), "Operación borrada.")
      }
    : undefined
  return (
    <FormModal title={`${item ? "Editar operación" : "Nueva operación"} · ${asset.name}`} onClose={onClose} onSubmit={submit} busy={busy} onDelete={remove}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="t-type" className={fieldLabel}>Tipo</label>
          <select id="t-type" className={fieldSelect} value={f.type} onChange={set("type")}>
            <option value="COMPRA">Compra / aportación</option>
            <option value="VENTA">Venta / retirada</option>
          </select>
        </div>
        <div>
          <label htmlFor="t-date" className={fieldLabel}>Fecha</label>
          <Input id="t-date" type="date" required value={f.date} onChange={set("date")} />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label htmlFor="t-amount" className={fieldLabel}>Cantidad (€)</label>
          <Input id="t-amount" inputMode="decimal" autoFocus required value={f.amount} onChange={set("amount")} placeholder="0,00" />
        </div>
        <div>
          <label htmlFor="t-price" className={fieldLabel}>Precio por unidad (€)</label>
          <Input id="t-price" inputMode="decimal" required value={f.price} onChange={set("price")} />
        </div>
        <div>
          <label htmlFor="t-fee" className={fieldLabel}>Comisión</label>
          <Input id="t-fee" inputMode="decimal" value={f.fee} onChange={set("fee")} placeholder="0" />
        </div>
      </div>
      <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-sm">
        <span className="text-muted-foreground">{f.type === "VENTA" ? "Unidades vendidas" : "Unidades compradas"}</span>
        <b className="tabular-nums">{computedUnits > 0 && Number.isFinite(computedUnits) ? units(computedUnits) : "—"}</b>
      </div>
      <p className="text-xs text-muted-foreground">La cantidad es lo que pusiste en euros (sin la comisión). Las unidades se calculan dividiendo entre el precio.</p>
      <div>
        <label htmlFor="t-note" className={fieldLabel}>Nota</label>
        <Input id="t-note" value={f.note} onChange={set("note")} placeholder="Opcional" />
      </div>
    </FormModal>
  )
}
