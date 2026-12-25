import { apiFetch, describeApiError } from "@/lib/api"
import { loadAndRemember } from "@/lib/memory-cache"
import type { ImportPayload } from "@/lib/accounts-import"

export type AccountType = "ENTRADAS" | "AMAZON" | "RAFFLES" | "VENTA" | "OTRA"
export type AccountStatus = "ACTIVA" | "VERIFICAR" | "BLOQUEADA" | "REPOSO"

export interface Section { id: string; name: string; type: AccountType }
export interface Holder { id: string; name: string; relation: string | null }
export interface Line { id: string; device: string; phone: string | null; operator: string | null; notes: string | null; holderId: string | null; hasPin: boolean; hasPuk: boolean }
export interface PayCard { id: string; bank: string; last4: string | null; expiry: string | null; notes: string | null; holderId: string | null; hasNumber: boolean; hasCvv: boolean }
export interface Account {
  id: string
  sectionId: string
  email: string
  alias: string | null
  status: AccountStatus
  goodQueue: boolean
  address: string | null
  lastUsedAt: string | null
  notes: string | null
  holderId: string | null
  lineId: string | null
  cardId: string | null
  hasPassword: boolean
}
export interface Overview { sections: Section[]; holders: Holder[]; lines: Line[]; cards: PayCard[]; accounts: Account[] }

export type SecretKind = "account" | "card" | "line"
export type SecretField = "password" | "number" | "cvv" | "pin" | "puk"

export const TYPE_LABELS: Record<AccountType, string> = {
  ENTRADAS: "Entradas",
  AMAZON: "Amazon",
  RAFFLES: "Raffles",
  VENTA: "Venta",
  OTRA: "Otra",
}
export const STATUS_LABELS: Record<AccountStatus, string> = {
  ACTIVA: "Activa",
  VERIFICAR: "Por verificar",
  BLOQUEADA: "Bloqueada",
  REPOSO: "En reposo",
}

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

async function call<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {}
  const res = await apiFetch(path, {
    ...rest,
    ...(json !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(json) }),
  })
  if (!res.ok) throw await errorOf(res)
  return (await res.json()) as T
}

export const ACCOUNTS_KEY = "/accounts"
/** Todo menos los secretos, que se piden de uno en uno y no se recuerdan nunca. */
export const fetchOverview = () => loadAndRemember(ACCOUNTS_KEY, () => call<Overview>(ACCOUNTS_KEY))

/** Un secreto descifrado (contraseña, número de tarjeta, CVV, PIN o PUK). */
export async function fetchSecret(kind: SecretKind, id: string, field: SecretField): Promise<string> {
  const q = new URLSearchParams({ kind, id, field })
  const { value } = await call<{ value: string | null }>(`/accounts/secret?${q}`)
  return value ?? ""
}

type Collection = "sections" | "holders" | "lines" | "cards" | "items"
export const createItem = <T,>(c: Collection, data: unknown) => call<T>(`/accounts/${c}`, { method: "POST", json: data })
export const updateItem = <T,>(c: Collection, id: string, data: unknown) => call<T>(`/accounts/${c}/${id}`, { method: "PATCH", json: data })
export const deleteItem = (c: Collection, id: string) => call<unknown>(`/accounts/${c}/${id}`, { method: "DELETE" })
export const importAccounts = (payload: ImportPayload) =>
  call<{ sections: number; holders: number; lines: number; cards: number; accounts: number }>("/accounts/import", { method: "POST", json: payload })

/**
 * Copia al portapapeles. Si el valor hay que pedirlo al servidor, se usa
 * ClipboardItem con una promesa: así Safari no pierde el permiso del clic.
 */
export async function copyText(value: string | (() => Promise<string>)): Promise<void> {
  if (typeof value === "string") return navigator.clipboard.writeText(value)
  if (typeof ClipboardItem !== "undefined" && "write" in navigator.clipboard) {
    const blob = value().then((v) => new Blob([v], { type: "text/plain" }))
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })])
      return
    } catch {
      // algunos navegadores no aceptan promesas: se copia el valor ya resuelto
    }
  }
  return navigator.clipboard.writeText(await value())
}
