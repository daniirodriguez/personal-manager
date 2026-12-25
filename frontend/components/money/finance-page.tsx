"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, FileUp, HandCoins, Landmark, NotebookPen, Pencil, Plus, Trash2 } from "lucide-react"
import { gsap } from "gsap"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LoadError } from "@/components/load-error"
import { useUserRole } from "@/components/auth-guard"
import { notify, confirmAction } from "@/components/feedback"
import { cn } from "@/lib/utils"
import { prefersReducedMotion } from "@/lib/motion"
import { peek, sameData } from "@/lib/memory-cache"
import { BarChart } from "@/components/money/charts"
import { FormModal, fieldLabel, fieldSelect } from "@/components/money/modal"
import { readMoneyWorkbook, type MoneyImport } from "@/lib/money-import"
import {
  ACCOUNT_KIND_LABELS,
  api,
  BLOCK_LABELS,
  currentMonth,
  debtLeft,
  eur2,
  fetchFinance,
  financeKey,
  MONTH_NAMES,
  MONTHS,
  todayIso,
  type AccountKind,
  type Block,
  type Category,
  type Debt,
  type Entry,
  type FinAccount,
  type FinanceOverview,
  type Tracking,
} from "@/lib/money-api"

type Dialog =
  | { kind: "entry"; item?: Entry; categoryId?: string }
  | { kind: "category"; item?: Category; block?: Block }
  | { kind: "account"; item?: FinAccount }
  | { kind: "debt"; item?: Debt }
  | { kind: "payment"; debt: Debt }

const BLOCKS: Block[] = ["INGRESOS", "VITALES", "EXTRAORDINARIOS"]
const shiftMonth = (m: string, d: number) => {
  const [y, mm] = m.split("-").map(Number)
  const date = new Date(Date.UTC(y, mm - 1 + d, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`
}
const dateEs = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/")

export function FinancePage() {
  const role = useUserRole()
  const [month, setMonth] = useState(currentMonth)
  const [loaded, setLoaded] = useState<FinanceOverview | null>(() => peek(financeKey(month)))
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [importing, setImporting] = useState<MoneyImport | null>(null)
  const [trackingOpen, setTrackingOpen] = useState(false)
  const [notesFor, setNotesFor] = useState<FinAccount | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const animated = useRef(loaded !== null) // lo recordado aparece ya puesto, sin entrada
  const lastLoad = useRef(0)
  const shownMonth = useRef(month) // el mes en pantalla, aunque quien recargue empezara en otro

  // Mientras llega otro mes: cuentas, categorías y deudas son las mismas en todos;
  // las anotaciones (y los totales de otro año) se vacían para no mezclar meses.
  const data = useMemo<FinanceOverview | null>(() => {
    if (!loaded || loaded.month === month) return loaded
    return { ...loaded, month, entries: [], months: loaded.month.slice(0, 4) === month.slice(0, 4) ? loaded.months : [] }
  }, [loaded, month])

  const load = useCallback(() => {
    const n = ++lastLoad.current // una respuesta tardía de otro mes no cuenta
    fetchFinance(shownMonth.current)
      .then((d) => {
        if (n !== lastLoad.current) return
        setLoaded((v) => (sameData(v, d) ? v : d))
        setError(null)
      })
      .catch((e: unknown) => {
        if (n === lastLoad.current) setError(e instanceof Error ? e.message : "No se han podido cargar las finanzas.")
      })
  }, [])
  const goMonth = (d: number) => {
    const next = shiftMonth(shownMonth.current, d)
    shownMonth.current = next
    const known = peek<FinanceOverview>(financeKey(next))
    if (known) setLoaded(known)
    setMonth(next)
  }
  useEffect(() => {
    if (role === "admin") load()
  }, [role, load, month])

  // Entrada escalonada y barras que se llenan: solo la primera vez.
  useEffect(() => {
    if (animated.current || !data || !rootRef.current || prefersReducedMotion()) return
    animated.current = true
    gsap.from(rootRef.current.querySelectorAll("[data-anim]"), { opacity: 0, y: 12, duration: 0.45, stagger: 0.04, ease: "power3.out", clearProps: "transform,opacity" })
    gsap.from(rootRef.current.querySelectorAll("[data-fill]"), { scaleX: 0, transformOrigin: "0 50%", duration: 0.8, stagger: 0.02, ease: "power3.out", delay: 0.2 })
  }, [data])

  const spentBy = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of data?.entries ?? []) map.set(e.categoryId, (map.get(e.categoryId) ?? 0) + e.amount)
    return map
  }, [data])

  if (role !== "admin") return <div className="glass rounded-[20px] p-6 text-sm text-muted-foreground">Este apartado solo está disponible para el administrador.</div>

  const cats = (data?.categories ?? []).filter((c) => !c.archived)
  const blockSum = (b: Block) => cats.filter((c) => c.block === b).reduce((s, c) => s + (spentBy.get(c.id) ?? 0), 0)
  const blockBudget = (b: Block) => cats.filter((c) => c.block === b).reduce((s, c) => s + (c.monthlyBudget ?? 0), 0)
  const income = blockSum("INGRESOS")
  const expense = blockSum("VITALES") + blockSum("EXTRAORDINARIOS")
  const accounts = (data?.accounts ?? []).filter((a) => !a.archived)
  // Solo cuentas bancarias, huchas y crédito: sin efectivo ni otros bienes.
  const bankAccounts = accounts.filter((a) => a.kind !== "OTRO" && a.kind !== "EFECTIVO")
  const totalBanks = bankAccounts.reduce((s, a) => s + a.balance, 0)
  // Dinero en cuentas previsto (desde el punto de partida) frente a lo que hay de verdad en los bancos.
  const tracking = data?.tracking ?? null
  const gap = tracking ? Math.round((totalBanks - tracking.expected) * 100) / 100 : 0
  const trackingNote = !tracking
    ? "Toca para fijar el punto de partida"
    : gap === 0
      ? `Desde el ${dateEs(tracking.startDate)} · cuadra con tus bancos ✓`
      : gap < 0
        ? `Desde el ${dateEs(tracking.startDate)} · faltan ${eur2(-gap)} de gastos por anotar`
        : `Desde el ${dateEs(tracking.startDate)} · faltan ${eur2(gap)} de ingresos por anotar`
  const [y, m] = month.split("-").map(Number)
  const monthLabel = `${MONTH_NAMES[m - 1]} ${y}`
  const catName = (id: string) => cats.find((c) => c.id === id)?.name ?? "—"
  const accName = (id: string | null) => (id ? accounts.find((a) => a.id === id)?.name : null)

  const removeItem = async (path: "accounts" | "debts", id: string, what: string) => {
    if (!(await confirmAction({ title: "Borrar", message: `Se borrará ${what}. No se puede deshacer.`, confirmLabel: "Borrar", destructive: true }))) return
    try {
      await api(`/finance/${path}/${id}`, "DELETE")
      notify("Borrado.", "success")
      load()
    } catch (e) {
      notify(`No se ha podido borrar.\n${e instanceof Error ? e.message : ""}`, "error")
    }
  }
  const pickFile = async (file: File | undefined) => {
    if (!file) return
    try {
      setImporting(await readMoneyWorkbook(await file.arrayBuffer()))
    } catch (e) {
      notify(`No se ha podido leer el archivo.\n${e instanceof Error ? e.message : ""}`, "error")
    }
  }
  const confirmImport = async () => {
    if (!importing) return
    try {
      const r = await api<{ accounts: number; categories: number; entries: number; years: number }>("/finance/import", "POST", {
        accounts: importing.accounts,
        categories: importing.categories,
        entries: importing.entries,
        years: importing.years,
      })
      notify(`Importado: ${r.accounts} cuentas, ${r.categories} categorías, ${r.entries} importes y ${r.years} años de patrimonio.`, "success")
      setImporting(null)
      load()
    } catch (e) {
      notify(`No se ha importado nada.\n${e instanceof Error ? e.message : ""}`, "error")
    }
  }

  return (
    <div ref={rootRef} className="flex flex-col gap-5">
      {error && <LoadError message={error} onRetry={load} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Finanzas</h1>
          <p className="mt-1 text-sm text-muted-foreground">Tus cuentas, el presupuesto del mes por bloques y las deudas.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="glass flex items-center gap-1 rounded-full p-1">
            <button type="button" aria-label="Mes anterior" onClick={() => goMonth(-1)} className="grid size-8 place-items-center rounded-full hover:bg-accent"><ChevronLeft className="size-4" /></button>
            <span className="min-w-32 text-center text-sm font-semibold capitalize">{monthLabel}</span>
            <button type="button" aria-label="Mes siguiente" onClick={() => goMonth(1)} className="grid size-8 place-items-center rounded-full hover:bg-accent"><ChevronRight className="size-4" /></button>
          </div>
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-sm font-medium hover:bg-accent">
            <FileUp className="size-4" /> Importar de Excel
            <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => { void pickFile(e.target.files?.[0]); e.target.value = "" }} />
          </label>
          <Button className="hidden h-9 gap-2 rounded-full sm:inline-flex" onClick={() => setDialog({ kind: "entry" })} disabled={!cats.length}>
            <Plus className="size-4" /> Anotar
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { l: "Ahorro del mes", v: income - expense, s: "Ingresos − gastos", hero: true },
          { l: "Ingresos", v: income, s: `de ${eur2(blockBudget("INGRESOS"))} previstos` },
          { l: "Gastos", v: expense, s: `de ${eur2(blockBudget("VITALES") + blockBudget("EXTRAORDINARIOS"))} de presupuesto` },
          { l: "Dinero en cuentas", v: tracking ? tracking.expected : totalBanks, s: trackingNote, onClick: () => setTrackingOpen(true), warn: tracking !== null && gap !== 0 },
        ].map((k) => {
          const inner = (
            <>
              <span className={cn("text-[11px] font-semibold uppercase tracking-wider", k.hero ? "text-primary-foreground/75" : "text-muted-foreground")}>{k.l}</span>
              <span className={cn("font-display text-2xl font-extrabold tabular-nums", !k.hero && k.l === "Ahorro del mes" && k.v < 0 && "text-red-400")}>{eur2(k.v)}</span>
              <span className={cn("text-xs", k.hero ? "text-primary-foreground/75" : "warn" in k && k.warn ? "text-amber-300" : "text-muted-foreground")}>{k.s}</span>
            </>
          )
          const cls = cn("glass grid gap-1 rounded-[20px] px-5 py-4 text-left", k.hero && "border-transparent bg-linear-to-br from-[oklch(0.76_0.11_190)] to-[oklch(0.62_0.1_195)] text-primary-foreground")
          return "onClick" in k && k.onClick ? (
            <button key={k.l} type="button" data-anim onClick={k.onClick} title="Punto de partida del seguimiento" className={cn(cls, "transition-colors hover:border-primary/40")}>{inner}</button>
          ) : (
            <div key={k.l} data-anim className={cls}>{inner}</div>
          )
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {/* Presupuesto por bloques */}
        <div className="flex min-w-0 flex-col gap-4">
          {data && !cats.length && (
            <div className="glass rounded-[20px] p-6 text-sm text-muted-foreground">
              Aún no hay categorías. Importa tu hoja de Excel o crea la primera con el <b>+</b> de cada bloque.
            </div>
          )}
          {BLOCKS.map((b) => {
            const list = cats.filter((c) => c.block === b)
            return (
              <section key={b} data-anim className="glass overflow-hidden rounded-[20px]">
                <header className="flex items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
                  <h2 className="text-[15px] font-bold">{BLOCK_LABELS[b]}</h2>
                  <span className="ml-auto text-[13px] text-muted-foreground"><b className="text-foreground tabular-nums">{eur2(blockSum(b))}</b>{blockBudget(b) ? ` de ${eur2(blockBudget(b))}` : ""}</span>
                  <button type="button" aria-label={`Añadir categoría a ${BLOCK_LABELS[b]}`} title="Añadir categoría" onClick={() => setDialog({ kind: "category", block: b })} className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"><Plus className="size-4" /></button>
                </header>
                {list.map((c) => {
                  const spent = spentBy.get(c.id) ?? 0
                  const budget = c.monthlyBudget ?? 0
                  const p = budget ? Math.min((spent / budget) * 100, 100) : spent ? 100 : 0
                  const tone = b === "INGRESOS" ? "from-green-600 to-green-400" : budget && spent > budget ? "from-red-500 to-red-400" : budget && spent / budget >= 0.85 ? "from-amber-500 to-amber-300" : "from-teal-600 to-primary"
                  return (
                    <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2.5 last:border-0 sm:grid-cols-[minmax(140px,1fr)_minmax(0,2fr)_150px_auto] sm:px-5">
                      <button type="button" onClick={() => setDialog({ kind: "category", item: c })} className="truncate text-left text-[13.5px] hover:underline" title="Editar categoría">{c.name}</button>
                      <div className="order-last col-span-3 h-2 overflow-hidden rounded-full bg-muted sm:order-none sm:col-span-1">
                        <div data-fill className={cn("h-full rounded-full bg-linear-to-r", tone)} style={{ width: `${p}%` }} />
                      </div>
                      <span className="text-right text-[13px] tabular-nums"><b>{eur2(spent)}</b>{budget ? <span className="text-muted-foreground"> / {eur2(budget)}</span> : null}</span>
                      <button type="button" aria-label={`Anotar en ${c.name}`} onClick={() => setDialog({ kind: "entry", categoryId: c.id })} className="grid size-8 place-items-center rounded-xl border border-border text-muted-foreground hover:bg-accent hover:text-foreground"><Plus className="size-4" /></button>
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>

        {/* Cuentas y deudas */}
        <div className="flex min-w-0 flex-col gap-4">
          <section data-anim className="glass rounded-[20px] px-5 py-4">
            <header className="mb-2 flex items-center gap-2">
              <Landmark className="size-4 text-primary" />
              <h2 className="text-[15px] font-bold" title="Suma de todas las cuentas sin el efectivo">Cuentas · <span className={cn("tabular-nums", totalBanks < 0 && "text-red-400")}>{eur2(totalBanks)}</span></h2>
              <Button size="sm" variant="outline" className="ml-auto h-8 rounded-full" onClick={() => setDialog({ kind: "account" })}><Plus className="size-3.5" /> Añadir</Button>
            </header>
            {accounts.length === 0 && <p className="py-3 text-sm text-muted-foreground">Sin cuentas todavía.</p>}
            {accounts.map((a) => (
              <div key={a.id} className="flex items-center gap-1 border-b border-border last:border-0">
                <button type="button" onClick={() => setDialog({ kind: "account", item: a })} className="flex min-w-0 flex-1 items-center gap-3 py-2.5 text-left text-[13.5px] hover:bg-white/[0.02]">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/15 text-[10px] font-extrabold text-primary">{a.name.slice(0, 2).toUpperCase()}</span>
                  <span className="min-w-0 truncate">{a.name}<span className="block text-[11px] text-muted-foreground">{ACCOUNT_KIND_LABELS[a.kind]}{a.balanceUpdatedAt ? ` · actualizado ${dateEs(a.balanceUpdatedAt)}` : ""}</span></span>
                  <b className={cn("ml-auto font-semibold tabular-nums", a.balance < 0 && "text-red-400")}>{eur2(a.balance)}</b>
                </button>
                {a.kind === "EFECTIVO" && (
                  <button type="button" aria-label={`Anotaciones de ${a.name}`} title="Anotaciones" onClick={() => setNotesFor(a)} className="relative grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
                    <NotebookPen className="size-3.5" />
                    {a.notes && <span aria-hidden="true" className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary" />}
                  </button>
                )}
                <button type="button" aria-label={`Borrar la cuenta ${a.name}`} title="Borrar cuenta" onClick={() => void removeItem("accounts", a.id, `la cuenta «${a.name}». Las anotaciones que la usaban se quedan sin cuenta`)} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-400"><Trash2 className="size-3.5" /></button>
              </div>
            ))}
          </section>

          <section data-anim id="deudas" className="glass rounded-[20px] px-5 py-4">
            <header className="mb-2 flex items-center gap-2">
              <HandCoins className="size-4 text-primary" />
              <h2 className="text-[15px] font-bold">Deudas</h2>
              <Button size="sm" variant="outline" className="ml-auto h-8 rounded-full" onClick={() => setDialog({ kind: "debt" })}><Plus className="size-3.5" /> Añadir</Button>
            </header>
            {(data?.debts ?? []).length === 0 && <p className="py-3 text-sm text-muted-foreground">Sin deudas.</p>}
            {(data?.debts ?? []).map((d) => {
              const left = debtLeft(d)
              const paid = d.total - left
              return (
                <div key={d.id} className="grid gap-2 border-b border-border py-3 last:border-0">
                  <div className="flex items-center gap-2 text-[13.5px]">
                    <button type="button" onClick={() => setDialog({ kind: "debt", item: d })} className="min-w-0 truncate text-left hover:underline">{d.person}</button>
                    <span className={cn("rounded-full border px-2 py-0.5 text-[10.5px] font-bold", d.direction === "DEBO" ? "border-orange-300/35 text-orange-300" : "border-sky-300/35 text-sky-300")}>{d.direction === "DEBO" ? "Le debes" : "Te debe"}</span>
                    <b className="ml-auto tabular-nums">{left ? eur2(left) : "Saldada"}</b>
                    <button type="button" aria-label={`Borrar la deuda con ${d.person}`} title="Borrar deuda" onClick={() => void removeItem("debts", d.id, `la deuda con ${d.person} y todos sus pagos`)} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-400"><Trash2 className="size-3.5" /></button>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted"><div data-fill className={cn("h-full rounded-full bg-linear-to-r", d.direction === "DEBO" ? "from-amber-500 to-amber-300" : "from-teal-600 to-primary")} style={{ width: `${(paid / d.total) * 100}%` }} /></div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{eur2(paid)} de {eur2(d.total)}{d.note ? ` · ${d.note}` : ""}</span>
                    {left > 0 && <button type="button" onClick={() => setDialog({ kind: "payment", debt: d })} className="ml-auto font-semibold text-primary hover:underline">Anotar pago</button>}
                  </div>
                </div>
              )
            })}
          </section>
        </div>
      </div>

      <section data-anim className="glass rounded-[20px] px-5 py-4">
        <h2 className="mb-2 text-[15px] font-bold">Ahorro por mes · {y}</h2>
        <BarChart values={(data?.months ?? []).map((x) => Math.round((x.income - x.expense) * 100) / 100)} labels={MONTHS} label={`Ahorro por mes en ${y}`} highlight={m - 1} />
      </section>

      <section data-anim className="glass overflow-hidden rounded-[20px]">
        <h2 className="border-b border-border px-5 py-3 text-[15px] font-bold">Anotaciones de {MONTH_NAMES[m - 1]}</h2>
        {(data?.entries ?? []).length === 0 && <p className="px-5 py-4 text-sm text-muted-foreground">Nada anotado este mes.</p>}
        {(data?.entries ?? []).map((e) => {
          const c = cats.find((x) => x.id === e.categoryId)
          return (
            <div key={e.id} className="flex items-center gap-3 border-b border-border px-5 py-2.5 text-[13.5px] last:border-0">
              <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">{dateEs(e.date).slice(0, 5)}</span>
              <span className="min-w-0 truncate">{catName(e.categoryId)}<span className="block truncate text-[11px] text-muted-foreground">{[accName(e.accountId), e.note].filter(Boolean).join(" · ")}</span></span>
              <b className={cn("ml-auto tabular-nums", c?.block === "INGRESOS" ? "text-emerald-400" : "")}>{c?.block === "INGRESOS" ? "+" : "−"}{eur2(e.amount)}</b>
              <button type="button" aria-label="Editar anotación" onClick={() => setDialog({ kind: "entry", item: e })} className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"><Pencil className="size-3.5" /></button>
            </div>
          )
        })}
      </section>

      {/* Anotar rápido en el móvil, encima del menú inferior */}
      <button
        type="button"
        onClick={() => setDialog({ kind: "entry" })}
        disabled={!cats.length}
        className="fixed right-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-20 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground shadow-[0_12px_30px_-10px_rgba(63,193,189,.8)] disabled:opacity-50 sm:hidden"
      >
        <Plus className="size-5" /> Anotar
      </button>

      {dialog && data && <FinanceDialog dialog={dialog} data={data} month={month} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load() }} />}

      {notesFor && <NotesDialog account={notesFor} onClose={() => setNotesFor(null)} onSaved={() => { setNotesFor(null); load() }} />}

      {trackingOpen && <TrackingDialog tracking={tracking} banks={totalBanks} onClose={() => setTrackingOpen(false)} onSaved={() => { setTrackingOpen(false); load() }} />}

      {importing && (
        <FormModal title={`Importar ${importing.year}`} onClose={() => setImporting(null)} onSubmit={confirmImport} submitLabel="Importar">
          <p className="text-sm text-muted-foreground">Esto es lo que he encontrado en tu libro. Si vuelves a importar, los importes de cada mes se sustituyen (no se duplican) y los saldos se actualizan.</p>
          <ul className="grid gap-1.5 text-sm">
            <li className="flex justify-between"><span>Categorías</span><b className="tabular-nums">{importing.categories.length}</b></li>
            {BLOCKS.map((b) => <li key={b} className="flex justify-between pl-4 text-muted-foreground"><span>{BLOCK_LABELS[b]}</span><span className="tabular-nums">{importing.categories.filter((c) => c.block === b).length}</span></li>)}
            <li className="flex justify-between"><span>Importes mensuales</span><b className="tabular-nums">{importing.entries.length}</b></li>
            <li className="flex justify-between"><span>Cuentas con saldo</span><b className="tabular-nums">{importing.accounts.length}</b></li>
            <li className="flex justify-between"><span>Años de patrimonio (hoja PN)</span><b className="tabular-nums">{importing.years.length}</b></li>
          </ul>
          <p className="text-xs text-muted-foreground">Cuentas: {importing.accounts.map((a) => a.name).join(", ")}.</p>
        </FormModal>
      )}
    </div>
  )
}

function FinanceDialog({ dialog, data, month, onClose, onSaved }: { dialog: Dialog; data: FinanceOverview; month: string; onClose: () => void; onSaved: () => void }) {
  const [busy, setBusy] = useState(false)
  const item = "item" in dialog ? dialog.item : undefined
  const defaultDate = month === todayIso().slice(0, 7) ? todayIso() : `${month}-01`
  const [f, setF] = useState<Record<string, string>>((): Record<string, string> => {
    switch (dialog.kind) {
      case "entry":
        return dialog.item
          ? { categoryId: dialog.item.categoryId, amount: String(dialog.item.amount), date: dialog.item.date.slice(0, 10), accountId: dialog.item.accountId ?? "", note: dialog.item.note ?? "" }
          : { categoryId: dialog.categoryId ?? data.categories.find((c) => c.block !== "INGRESOS")?.id ?? data.categories[0]?.id ?? "", amount: "", date: defaultDate, accountId: "", note: "" }
      case "category":
        return { name: dialog.item?.name ?? "", block: dialog.item?.block ?? dialog.block ?? "VITALES", monthlyBudget: dialog.item?.monthlyBudget != null ? String(dialog.item.monthlyBudget) : "" }
      case "account":
        return { name: dialog.item?.name ?? "", kind: dialog.item?.kind ?? "BANCO", balance: dialog.item ? String(dialog.item.balance) : "" }
      case "debt":
        return { person: dialog.item?.person ?? "", direction: dialog.item?.direction ?? "DEBO", total: dialog.item ? String(dialog.item.total) : "", since: dialog.item?.since.slice(0, 10) ?? todayIso(), note: dialog.item?.note ?? "" }
      case "payment":
        return { amount: String(debtLeft(dialog.debt)), date: todayIso(), note: "" }
    }
  })
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((v) => ({ ...v, [k]: e.target.value }))
  const n = (v: string) => Number(v.replace(",", "."))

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

  const path = { entry: "entries", category: "categories", account: "accounts", debt: "debts", payment: "" }[dialog.kind]
  const submit = () => {
    switch (dialog.kind) {
      case "entry": {
        const body = { categoryId: f.categoryId, amount: n(f.amount), date: f.date, accountId: f.accountId || null, note: f.note || null }
        if (!(body.amount > 0)) return notify("Indica un importe mayor que 0.", "error")
        return run(() => (item ? api(`/finance/entries/${item.id}`, "PATCH", body) : api("/finance/entries", "POST", body)), item ? "Anotación guardada." : `Anotado ${eur2(body.amount)}.`)
      }
      case "category": {
        const body = { name: f.name, block: f.block, monthlyBudget: f.monthlyBudget ? n(f.monthlyBudget) : null }
        return run(() => (item ? api(`/finance/categories/${item.id}`, "PATCH", body) : api("/finance/categories", "POST", body)), "Categoría guardada.")
      }
      case "account": {
        const body = { name: f.name, kind: f.kind, balance: f.balance === "" ? 0 : n(f.balance) }
        return run(() => (item ? api(`/finance/accounts/${item.id}`, "PATCH", body) : api("/finance/accounts", "POST", body)), "Cuenta guardada.")
      }
      case "debt": {
        const body = { person: f.person, direction: f.direction, total: n(f.total), since: f.since, note: f.note || null }
        return run(() => (item ? api(`/finance/debts/${item.id}`, "PATCH", body) : api("/finance/debts", "POST", body)), "Deuda guardada.")
      }
      case "payment":
        return run(() => api(`/finance/debts/${dialog.debt.id}/payments`, "POST", { amount: n(f.amount), date: f.date, note: f.note || null }), "Pago anotado.")
    }
  }
  const remove = item
    ? async () => {
        const what = { entry: "esta anotación", category: "la categoría y todas sus anotaciones", account: "la cuenta", debt: "la deuda y sus pagos", payment: "" }[dialog.kind]
        if (!(await confirmAction({ title: "Borrar", message: `Se borrará ${what}.`, confirmLabel: "Borrar", destructive: true }))) return
        await run(() => api(`/finance/${path}/${item.id}`, "DELETE"), "Borrado.")
      }
    : undefined

  const titles = { entry: item ? "Editar anotación" : "Anotar importe", category: item ? "Editar categoría" : "Nueva categoría", account: item ? "Editar cuenta" : "Nueva cuenta", debt: item ? "Editar deuda" : "Nueva deuda", payment: `Pago · ${dialog.kind === "payment" ? dialog.debt.person : ""}` }

  return (
    <FormModal title={titles[dialog.kind]} onClose={onClose} onSubmit={submit} busy={busy} onDelete={remove}>
      {dialog.kind === "entry" && (
        <>
          <div>
            <label htmlFor="e-cat" className={fieldLabel}>Categoría</label>
            <select id="e-cat" className={fieldSelect} value={f.categoryId} onChange={set("categoryId")} required>
              {BLOCKS.map((b) => (
                <optgroup key={b} label={BLOCK_LABELS[b]}>
                  {data.categories.filter((c) => c.block === b && !c.archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="e-amt" className={fieldLabel}>Importe (€)</label>
              <Input id="e-amt" inputMode="decimal" autoFocus required value={f.amount} onChange={set("amount")} placeholder="0,00" />
            </div>
            <div>
              <label htmlFor="e-date" className={fieldLabel}>Fecha</label>
              <Input id="e-date" type="date" required value={f.date} onChange={set("date")} />
            </div>
          </div>
          <div>
            <label htmlFor="e-acc" className={fieldLabel}>Cuenta (opcional)</label>
            <select id="e-acc" className={fieldSelect} value={f.accountId} onChange={set("accountId")}>
              <option value="">Sin indicar</option>
              {data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="e-note" className={fieldLabel}>Nota</label>
            <Input id="e-note" value={f.note} onChange={set("note")} placeholder="Opcional" />
          </div>
        </>
      )}
      {dialog.kind === "category" && (
        <>
          <div>
            <label htmlFor="c-name" className={fieldLabel}>Nombre</label>
            <Input id="c-name" required value={f.name} onChange={set("name")} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="c-block" className={fieldLabel}>Bloque</label>
              <select id="c-block" className={fieldSelect} value={f.block} onChange={set("block")}>
                {BLOCKS.map((b) => <option key={b} value={b}>{BLOCK_LABELS[b]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="c-budget" className={fieldLabel}>{f.block === "INGRESOS" ? "Previsto al mes (€)" : "Presupuesto al mes (€)"}</label>
              <Input id="c-budget" inputMode="decimal" value={f.monthlyBudget} onChange={set("monthlyBudget")} placeholder="Opcional" />
            </div>
          </div>
        </>
      )}
      {dialog.kind === "account" && (
        <>
          <div>
            <label htmlFor="a-name" className={fieldLabel}>Nombre</label>
            <Input id="a-name" required value={f.name} onChange={set("name")} placeholder="BBVA, bunq, Música…" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="a-kind" className={fieldLabel}>Tipo</label>
              <select id="a-kind" className={fieldSelect} value={f.kind} onChange={set("kind")}>
                {(Object.keys(ACCOUNT_KIND_LABELS) as AccountKind[]).map((k) => <option key={k} value={k}>{ACCOUNT_KIND_LABELS[k]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="a-bal" className={fieldLabel}>Saldo actual (€)</label>
              <Input id="a-bal" inputMode="decimal" value={f.balance} onChange={set("balance")} placeholder="0,00" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">«Otro bien» cuenta en el patrimonio pero no como dinero en cuentas (por ejemplo, tu material de música). En crédito, un saldo negativo es lo que debes.</p>
        </>
      )}
      {dialog.kind === "debt" && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="d-person" className={fieldLabel}>Persona</label>
              <Input id="d-person" required value={f.person} onChange={set("person")} placeholder="Hermana…" />
            </div>
            <div>
              <label htmlFor="d-dir" className={fieldLabel}>Tipo</label>
              <select id="d-dir" className={fieldSelect} value={f.direction} onChange={set("direction")}>
                <option value="DEBO">Le debo</option>
                <option value="ME_DEBEN">Me debe</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="d-total" className={fieldLabel}>Importe total (€)</label>
              <Input id="d-total" inputMode="decimal" required value={f.total} onChange={set("total")} />
            </div>
            <div>
              <label htmlFor="d-since" className={fieldLabel}>Desde</label>
              <Input id="d-since" type="date" required value={f.since} onChange={set("since")} />
            </div>
          </div>
          <div>
            <label htmlFor="d-note" className={fieldLabel}>Nota</label>
            <Input id="d-note" value={f.note} onChange={set("note")} placeholder="Para qué fue" />
          </div>
          {item && "payments" in item && item.payments.length > 0 && (
            <div className="grid gap-1 rounded-xl border border-border p-3 text-xs">
              <span className="font-semibold text-muted-foreground">Pagos</span>
              {item.payments.map((p) => (
                <div key={p.id} className="flex items-center gap-2">
                  <span className="tabular-nums">{dateEs(p.date)}</span><b className="tabular-nums">{eur2(p.amount)}</b><span className="truncate text-muted-foreground">{p.note}</span>
                  <button type="button" aria-label="Borrar pago" className="ml-auto text-muted-foreground hover:text-red-400" onClick={async () => { if (await confirmAction({ title: "Borrar pago", message: `Se borrará el pago de ${eur2(p.amount)}.`, confirmLabel: "Borrar", destructive: true })) await run(() => api(`/finance/payments/${p.id}`, "DELETE"), "Pago borrado.") }}><Trash2 className="size-3.5" /></button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {dialog.kind === "payment" && (
        <>
          <p className="text-sm text-muted-foreground">Queda {eur2(debtLeft(dialog.debt))} de {eur2(dialog.debt.total)}.</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="p-amt" className={fieldLabel}>Importe (€)</label>
              <Input id="p-amt" inputMode="decimal" autoFocus required value={f.amount} onChange={set("amount")} />
            </div>
            <div>
              <label htmlFor="p-date" className={fieldLabel}>Fecha</label>
              <Input id="p-date" type="date" required value={f.date} onChange={set("date")} />
            </div>
          </div>
          <div>
            <label htmlFor="p-note" className={fieldLabel}>Nota</label>
            <Input id="p-note" value={f.note} onChange={set("note")} placeholder="Opcional" />
          </div>
        </>
      )}
    </FormModal>
  )
}

/** Punto de partida de «Dinero en cuentas»: desde ese día se suman ingresos y se restan gastos (sin efectivo). */
function TrackingDialog({ tracking, banks, onClose, onSaved }: { tracking: Tracking | null; banks: number; onClose: () => void; onSaved: () => void }) {
  const firstOfNextMonth = (() => {
    const [y, m] = todayIso().split("-").map(Number)
    return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`
  })()
  const [date, setDate] = useState(tracking?.startDate ?? (todayIso().slice(8) === "01" ? todayIso() : firstOfNextMonth))
  const [amount, setAmount] = useState(String(tracking?.startAmount ?? Math.round(banks * 100) / 100))
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const startAmount = Number(amount.replace(",", "."))
    if (!Number.isFinite(startAmount)) return notify("Indica el saldo de partida.", "error")
    setBusy(true)
    try {
      await api("/finance/tracking", "PUT", { startDate: date, startAmount })
      notify("Punto de partida guardado.", "success")
      onSaved()
    } catch (e) {
      notify(`No se ha guardado.\n${e instanceof Error ? e.message : ""}`, "error")
    } finally {
      setBusy(false)
    }
  }
  const remove = tracking
    ? async () => {
        if (!(await confirmAction({ title: "Quitar seguimiento", message: "«Dinero en cuentas» volverá a mostrar solo la suma de tus bancos.", confirmLabel: "Quitar", destructive: true }))) return
        setBusy(true)
        try {
          await api("/finance/tracking", "DELETE")
          onSaved()
        } catch (e) {
          notify(`No se ha podido quitar.\n${e instanceof Error ? e.message : ""}`, "error")
        } finally {
          setBusy(false)
        }
      }
    : undefined
  return (
    <FormModal title="Punto de partida" onClose={onClose} onSubmit={save} busy={busy} onDelete={remove}>
      <p className="text-sm text-muted-foreground">
        Pon lo que tenías en los bancos al <b>empezar</b> ese día (sin efectivo). Desde entonces, «Dinero en cuentas» suma tus ingresos y resta tus gastos anotados. Si coincide con «Cuentas», lo tienes todo apuntado.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="t-date" className={fieldLabel}>Desde el día</label>
          <Input id="t-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div>
          <label htmlFor="t-amount" className={fieldLabel}>Saldo en bancos (€)</label>
          <Input id="t-amount" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Ahora mismo tus bancos suman {eur2(banks)}. Lo que pagues en efectivo, anótalo con la cuenta «Efectivo» para que no cuente aquí.</p>
      {tracking && (
        <p className="text-xs text-muted-foreground tabular-nums">
          Desde el {dateEs(tracking.startDate)}: {eur2(tracking.startAmount)} + {eur2(tracking.income)} de ingresos − {eur2(tracking.expense)} de gastos = <b className="text-foreground">{eur2(tracking.expected)}</b>
        </p>
      )}
    </FormModal>
  )
}

/** Anotaciones libres de una cuenta (por ejemplo, el efectivo): como las notas de una hoja de cálculo, pero sin límite práctico. */
function NotesDialog({ account, onClose, onSaved }: { account: FinAccount; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(account.notes ?? "")
  const [busy, setBusy] = useState(false)
  const changed = text !== (account.notes ?? "")
  const close = async () => {
    if (changed && !(await confirmAction({ title: "Cambios sin guardar", message: "Si cierras ahora se pierden los cambios de las anotaciones.", confirmLabel: "Cerrar sin guardar", destructive: true }))) return
    onClose()
  }
  const save = async () => {
    if (!changed) return onClose()
    setBusy(true)
    try {
      await api(`/finance/accounts/${account.id}`, "PATCH", { notes: text })
      notify("Anotaciones guardadas.", "success")
      onSaved()
    } catch (e) {
      notify(`No se han guardado.\n${e instanceof Error ? e.message : ""}`, "error")
    } finally {
      setBusy(false)
    }
  }
  const updated = account.notesUpdatedAt ? new Date(account.notesUpdatedAt).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" }) : null
  return (
    <FormModal title={`Anotaciones · ${account.name}`} onClose={() => void close()} onSubmit={save} busy={busy} submitLabel="Guardar" wide>
      <textarea
        aria-label={`Anotaciones de ${account.name}`}
        autoFocus
        value={text}
        maxLength={100_000}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // Ctrl+S o Cmd+S guarda sin cerrar el teclado en el móvil
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
            e.preventDefault()
            void save()
          }
        }}
        placeholder="Apunta aquí lo que quieras del efectivo: quién te debe, entregas, lo que guardas en cada sitio…"
        className="min-h-[55dvh] w-full resize-y rounded-xl border border-input bg-background p-3 text-sm leading-relaxed text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <p className="text-xs text-muted-foreground">
        {updated ? `Última vez guardado: ${updated}` : "Aún sin anotaciones"} · {text.length.toLocaleString("es-ES")} caracteres
        {changed && <span className="text-amber-300"> · sin guardar</span>}
      </p>
    </FormModal>
  )
}
