import { apiFetch, describeApiError } from "@/lib/api"
import { loadAndRemember } from "@/lib/memory-cache"

/* Finanzas, inversiones y patrimonio: tipos y llamadas a la API (solo administrador). */

export type Block = "INGRESOS" | "VITALES" | "EXTRAORDINARIOS"
export type AccountKind = "BANCO" | "EFECTIVO" | "CREDITO" | "HUCHA" | "OTRO"
export type DebtDirection = "DEBO" | "ME_DEBEN"
export type InvestmentKind = "FONDO" | "ETF" | "CRIPTO" | "ACCION" | "OTRO"
export type PriceSource = "KRAKEN" | "YAHOO" | "MANUAL"

export interface FinAccount { id: string; name: string; kind: AccountKind; balance: number; balanceUpdatedAt: string | null; order: number; archived: boolean; notes: string | null; notesUpdatedAt: string | null }
export interface Category { id: string; name: string; block: Block; monthlyBudget: number | null; order: number; archived: boolean }
export interface Entry { id: string; categoryId: string; amount: number; date: string; accountId: string | null; note: string | null }
export interface DebtPayment { id: string; amount: number; date: string; note: string | null }
export interface Debt { id: string; person: string; direction: DebtDirection; total: number; note: string | null; since: string; payments: DebtPayment[] }
/** Seguimiento de «Dinero en cuentas»: saldo de partida + ingresos − gastos anotados desde ese día (sin efectivo). */
export interface Tracking { startDate: string; startAmount: number; income: number; expense: number; expected: number }
export interface FinanceOverview { month: string; accounts: FinAccount[]; categories: Category[]; entries: Entry[]; debts: Debt[]; months: { income: number; expense: number }[]; tracking: Tracking | null }

export interface InvestmentTx { id: string; assetId: string; type: "COMPRA" | "VENTA"; date: string; units: number; price: number; fee: number; note: string | null }
export interface Asset {
  id: string
  name: string
  broker: string
  kind: InvestmentKind
  isin: string | null
  priceSource: PriceSource
  quoteSymbol: string | null
  lastPrice: number | null
  prevClose: number | null
  lastPriceAt: string | null
  priceError: string | null
  history: [string, number][] | null
  archived: boolean
  txs: InvestmentTx[]
}
export interface SearchResult { symbol: string; name: string; exchange: string; type: string }

export interface WealthBreakdown { banco: number; efectivo: number; otros: number; inversiones: number; stock: number; entradas: number; cobros: number; teDeben: number; debes: number }
export interface Snapshot { id: string; date: string; netWorth: number; portfolio: number | null; invested: number | null; source: string }
export interface WealthOverview { netWorth: number; breakdown: WealthBreakdown; portfolio: { value: number; invested: number }; snapshots: Snapshot[] }

export const BLOCK_LABELS: Record<Block, string> = { INGRESOS: "Ingresos", VITALES: "Gastos vitales y negocio", EXTRAORDINARIOS: "Gastos extraordinarios" }
export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = { BANCO: "Banco", EFECTIVO: "Efectivo", CREDITO: "Crédito / aplazado", HUCHA: "Hucha", OTRO: "Otro bien" }
export const KIND_LABELS: Record<InvestmentKind, string> = { FONDO: "Fondo", ETF: "ETF", CRIPTO: "Cripto", ACCION: "Acción", OTRO: "Otro" }

async function errorOf(res: Response) {
  try {
    const body = (await res.json()) as { message?: string | string[] }
    const msg = Array.isArray(body.message) ? body.message.join(" ") : body.message
    if (msg && res.status !== 401) return new Error(msg)
  } catch {
    // sin cuerpo
  }
  return new Error(describeApiError(res.status))
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await apiFetch(path, {
    method,
    ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  })
  if (!res.ok) throw await errorOf(res)
  return (await res.json()) as T
}

// Lecturas de pantallas completas: siempre se piden, y lo último recibido se recuerda (memory-cache).
export const WEALTH_KEY = "/wealth"
export const INVESTMENTS_KEY = "/investments"
export const INFLATION_KEY = "/investments/inflation"
export const financeKey = (month: string) => `/finance?month=${month}`
export const fetchWealth = () => loadAndRemember(WEALTH_KEY, () => api<WealthOverview>(WEALTH_KEY))
export const fetchFinance = (month: string) => loadAndRemember(financeKey(month), () => api<FinanceOverview>(financeKey(month)))
export const fetchInvestments = () => loadAndRemember(INVESTMENTS_KEY, () => api<Asset[]>(INVESTMENTS_KEY))
export const fetchInflation = () => loadAndRemember(INFLATION_KEY, () => api<Inflation>(INFLATION_KEY))

// Crear un formateador cuesta mucho más que usarlo: hay uno por número de decimales.
const EUR_FORMATS = new Map<number, Intl.NumberFormat>()
export const eur = (n: number, decimals = 0) => {
  let f = EUR_FORMATS.get(decimals)
  if (!f) {
    f = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    EUR_FORMATS.set(decimals, f)
  }
  return f.format(n)
}
export const eur2 = (n: number) => eur(n, 2)
export const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1).replace(".", ",")} %`
const MADRID_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" })
export const todayIso = () => MADRID_DAY.format(new Date())
export const currentMonth = () => todayIso().slice(0, 7)
export const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]
export const MONTH_NAMES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

export interface Inflation { series: [string, number][]; source: string }

/**
 * Factor para pasar euros de una fecha a euros de hoy según el IPCA:
 * índice del último mes publicado ÷ índice del mes de la fecha.
 */
export function inflationFactor(inf: Inflation | null) {
  const series = inf?.series ?? []
  if (!series.length) return null
  const map = new Map(series)
  const [firstMonth, firstValue] = series[0]
  const [lastMonth, lastValue] = series[series.length - 1]
  return (date: string) => {
    const m = date.slice(0, 7)
    if (m >= lastMonth) return 1
    const v = m < firstMonth ? firstValue : map.get(m)
    return v ? lastValue / v : 1
  }
}

/**
 * Unidades y coste (medio ponderado) de un activo a partir de sus operaciones, hasta una fecha.
 * Con `factor`, el coste de cada operación se expresa en euros de hoy (ajustado a la inflación).
 */
export function positionOf(txs: InvestmentTx[], until?: string, factor?: (date: string) => number) {
  let units = 0
  let cost = 0
  for (const t of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    if (until && t.date.slice(0, 10) > until) break
    if (t.type === "COMPRA") {
      units += t.units
      cost += (t.units * t.price + t.fee) * (factor ? factor(t.date) : 1)
    } else {
      const avg = units > 0 ? cost / units : 0
      units -= t.units
      cost -= avg * t.units
    }
  }
  return { units: Math.max(units, 0), cost: Math.max(cost, 0) }
}

/** Lo que queda por pagar de una deuda. */
export const debtLeft = (d: Debt) => Math.max(d.total - d.payments.reduce((s, p) => s + p.amount, 0), 0)
