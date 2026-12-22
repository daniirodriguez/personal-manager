// Fecha de alta como autónomo: las operaciones anteriores no entran en la revisión fiscal.
export const BUSINESS_START_DATE = new Date(2026, 8, 28)

/** Venta «No apto»: algo personal que no es del negocio (sin factura, fuera del IVA y de las exportaciones). */
export const isPersonalSale = (product: { fiscalRegime?: string | null }) => product.fiscalRegime === "NO_APTO"

export const SALE_STATUSES = ["VENDIDO", "PENDIENTE", "ENVIO"]

export type PurchaseInvoiceStatus =
  | "ok" // tiene factura
  | "missing" // necesita factura y no la tiene
  | "no-regime" // falta el régimen de compra: no se sabe si necesita factura
  | "missing-proof" // REBU sin justificante de compra (no necesita factura)
  | "before-start" // compra anterior al alta

interface InvoiceCheckProduct {
  purchaseDate?: string | null
  purchaseFiscalRegime?: string | null
  facturaUrl?: string | null
}

// Todas las compras necesitan factura salvo las de REBU, que necesitan un
// justificante de compra (se sube en el mismo campo que la factura).
export function purchaseInvoiceStatus(product: InvoiceCheckProduct): PurchaseInvoiceStatus {
  if (!product.purchaseDate || new Date(product.purchaseDate) < BUSINESS_START_DATE) return "before-start"
  if (product.facturaUrl) return "ok"
  // REBU y «No apto» no deducen IVA: basta un justificante de la compra.
  if (product.purchaseFiscalRegime === "REBU" || product.purchaseFiscalRegime === "NO_APTO") return "missing-proof"
  if (!product.purchaseFiscalRegime) return "no-regime"
  return "missing"
}

export function quarterRange(year: number, quarter: number) {
  const startMonth = (quarter - 1) * 3
  return { start: new Date(year, startMonth, 1), end: new Date(year, startMonth + 3, 1) }
}

// Fecha del calendario de Madrid (AAAA-MM-DD) de una fecha guardada.
export function madridDateString(value: string | Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value))
}
