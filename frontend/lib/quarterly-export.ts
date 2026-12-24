import { calculatePurchaseTax, type PurchaseFiscalRegime } from "./purchase-tax"
import { calculateSaleTax } from "./sale-tax"
import {
  BUSINESS_START_DATE,
  SALE_STATUSES,
  isPersonalSale,
  saleAccrualDate,
  madridDateString,
  purchaseInvoiceStatus,
  quarterRange,
} from "./fiscal"

/* eslint-disable @typescript-eslint/no-explicit-any -- los productos llegan sin tipar desde la API */

const SALE_REGIME_LABELS: Record<string, string> = {
  REBU: "REBU",
  GENERAL_21: "General 21 %",
  GENERAL_10: "General 10 %",
  INTRACOMUNITARIA: "Intracomunitaria",
  EXPORTACION: "Exportación",
  NO_SUJETA: "No sujeta",
  NO_APTO: "No apto (personal)",
}

const PURCHASE_REGIME_LABELS: Record<string, string> = {
  REBU: "REBU",
  GENERAL_21: "IVA 21 %",
  CUSTOM_VAT: "IVA personalizado",
  IMPORT_EXEMPT: "Importación exenta",
  VAT_0: "IVA 0 %",
  NO_APTO: "No apto (IVA no deducible)",
}

const DESTINATION_LABELS: Record<string, string> = {
  CANARIAS: "Canarias",
  CEUTA_MELILLA: "Ceuta y Melilla",
  UNION_EUROPEA: "Unión Europea",
  ESTADOS_UNIDOS: "Estados Unidos",
  OTRO_PAIS: "Otro país",
  OTRO: "Otro destino",
}

const INVOICE_LABELS = {
  ok: "Sí",
  missing: "FALTA",
  "no-regime": "Falta el régimen de compra",
  "missing-proof": "Falta justificante de compra",
  requested: "Pedida, pendiente de recibir",
  unavailable: "El vendedor no la emite",
  "before-start": "Anterior al alta",
} as const


const isCash = (p: any) => String(p.sellPlatform || "").toLowerCase() === "efectivo"


const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

export function quarterlyData(allProducts: any[], year: number, quarter: number) {
  const { start, end } = quarterRange(year, quarter)
  // Las ventas «No apto» son cosas personales: no son del negocio ni van al gestor.
  const products = allProducts.filter((p) => !isPersonalSale(p))
  const inPeriod = (value?: string | null) => {
    if (!value) return false
    const date = new Date(value)
    return date >= BUSINESS_START_DATE && date >= start && date < end
  }

  // Cada venta entra en el trimestre de su devengo (o de su venta, si no hay fecha de devengo).
  const allSales = products
    .filter((p) => SALE_STATUSES.includes(p.status) && p.sellPrice != null && inPeriod(saleAccrualDate(p)))
    .sort((a, b) => +new Date(saleAccrualDate(a)!) - +new Date(saleAccrualDate(b)!))
  // Las ventas en efectivo van en un archivo aparte (el gestor las recibe por separado).
  const sales = allSales.filter((p) => !isCash(p))
  const cashSales = allSales.filter((p) => isCash(p))
  // Las compras en devolución no se dan al gestor como compras: se van a recuperar.
  // Se devuelven aparte para avisar de ellas (LEEME del ZIP).
  const inQuarter = products
    .filter((p) => inPeriod(p.purchaseDate))
    .sort((a, b) => +new Date(a.purchaseDate) - +new Date(b.purchaseDate))
  const purchases = inQuarter.filter((p) => p.status !== "DEVOLUCION")
  const returns = inQuarter.filter((p) => p.status === "DEVOLUCION")

  return { sales, cashSales, purchases, returns }
}

// --- CSV --------------------------------------------------------------------
// Separador «;» y coma decimal, como espera Excel en español. UTF-8 con BOM
// para que se vean bien las tildes al abrirlo.

type Cell = string | number | null | undefined

const csvDate = (value: string | null | undefined) =>
  value ? madridDateString(value).split("-").reverse().join("/") : ""
const csvMoney = (n: number | null | undefined) => (n == null ? "" : round(n).toFixed(2).replace(".", ","))

function csvFile(headers: string[], rows: Cell[][]): Uint8Array {
  const esc = (v: Cell) => {
    const t = v == null ? "" : String(v)
    return /[;"\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  const text = [headers, ...rows].map((r) => r.map(esc).join(";")).join("\r\n") + "\r\n"
  return new TextEncoder().encode("\uFEFF" + text)
}

/**
 * Referencia de una factura de venta dentro del PDF de facturas del ZIP:
 * número → página en la que empieza. Sin ella, la columna lleva solo el número.
 */
export interface SaleInvoiceRefs {
  pdfName: string
  pageByNumber: Map<string, number>
}

/** CSV del trimestre: resumen, ventas, compras y (si hay) ventas en efectivo. */
export function buildQuarterlyCsvs(products: any[], year: number, quarter: number, refs?: SaleInvoiceRefs) {
  const { sales, cashSales, purchases } = quarterlyData(products, year, quarter)
  const tag = `${year}-T${quarter}`

  // --- Ventas ---
  let totalSales = 0
  let totalRebuMargin = 0
  let totalVat = 0
  const salesRows: Cell[][] = sales.map((p: any) => {
    const tax = calculateSaleTax(p, false)
    const isRebu = p.fiscalRegime === "REBU"
    const margin = isRebu ? round(Math.max(0, Number(p.sellPrice) - Number(p.purchasePrice || 0))) : null
    const notes = !p.fiscalRegime ? "Falta el régimen de venta" : !tax ? "Falta el régimen de compra para estimar el IVA" : ""
    totalSales += Number(p.sellPrice)
    if (margin != null) totalRebuMargin += margin
    if (tax) totalVat += tax.vat
    // Su propia factura o la factura en la que va incluida junto a otro artículo.
    const invoice: string = p.saleInvoices?.[0]?.fullNumber ?? p.linkedInvoice?.fullNumber ?? ""
    const page = invoice ? refs?.pageByNumber.get(invoice) : undefined
    const reference = !invoice ? "" : page ? `${invoice} · ${refs!.pdfName}, pág. ${page}` : invoice
    return [
      csvDate(p.sellDate),
      csvDate(p.accrualDate),
      invoice,
      reference,
      p.sku,
      p.name,
      p.size,
      p.sellPlatform || "",
      "Plataforma / transferencia",
      csvMoney(Number(p.sellPrice)),
      csvMoney(Number(p.purchasePrice || 0)),
      SALE_REGIME_LABELS[p.fiscalRegime] || "",
      DESTINATION_LABELS[p.exportDestination] || "",
      csvMoney(margin),
      tax ? csvMoney(tax.vat) : "",
      p.status === "VENDIDO" || p.isCollected ? "Sí" : "No",
      notes,
    ]
  })
  const salesCsv = csvFile(
    [
      "Fecha venta", "Fecha devengo", "Nº factura", "Referencia factura", "SKU", "Producto", "Talla", "Plataforma",
      "Medio de cobro", "Precio venta", "Precio compra", "Régimen venta", "Destino", "Margen REBU", "IVA estimado",
      "Cobrado", "Observaciones",
    ],
    salesRows,
  )

  // --- Compras ---
  let totalPurchases = 0
  let totalInputVat = 0
  let missingInvoices = 0
  let missingProofs = 0
  const purchaseRows: Cell[][] = purchases.map((p: any) => {
    const price = Number(p.purchasePrice || 0)
    const regime = p.purchaseFiscalRegime as PurchaseFiscalRegime | null
    const tax = regime && regime !== "REBU" ? calculatePurchaseTax(price, regime, p.purchaseVatRate) : null
    const invoice = purchaseInvoiceStatus(p)
    if (invoice === "missing" || invoice === "no-regime") missingInvoices++
    if (invoice === "missing-proof") missingProofs++
    totalPurchases += price
    if (tax?.isValid) totalInputVat += tax.vat
    return [
      csvDate(p.purchaseDate),
      p.sku,
      p.name,
      p.size,
      p.supplier || "",
      csvMoney(price),
      PURCHASE_REGIME_LABELS[regime ?? ""] || "",
      tax?.isValid ? `${tax.rate} %` : "",
      tax?.isValid ? csvMoney(tax.netPrice) : "",
      tax?.isValid ? csvMoney(tax.vat) : "",
      csvMoney(Number(p.additionalPrice || 0)),
      (invoice === "ok" && regime === "REBU" ? "Sí (justificante)" : INVOICE_LABELS[invoice]) +
        (p.invoiceRequestNote && (invoice === "requested" || invoice === "unavailable") ? ` (${p.invoiceRequestNote})` : ""),
      p.isPaid ? "Sí" : "No",
    ]
  })
  const purchasesCsv = csvFile(
    [
      "Fecha compra", "SKU", "Producto", "Talla", "Proveedor", "Precio (IVA incl.)", "Régimen compra", "Tipo IVA",
      "Base imponible", "IVA soportado", "Gastos extra", "Factura / justificante", "Pagado",
    ],
    purchaseRows,
  )

  // --- Ventas en efectivo (aparte) ---
  let cashCsv: Uint8Array | null = null
  let totalCash = 0
  if (cashSales.length) {
    let totalProfit = 0
    const rows: Cell[][] = cashSales.map((p: any) => {
      const cost = Number(p.purchasePrice || 0) + Number(p.additionalPrice || 0) + Number(p.outboundShippingCost || 0)
      const profit = round(Number(p.sellPrice) - cost)
      totalCash += Number(p.sellPrice)
      totalProfit += profit
      return [
        csvDate(p.sellDate),
        p.sku,
        p.name,
        p.size,
        csvMoney(Number(p.purchasePrice || 0)),
        csvMoney(Number(p.additionalPrice || 0)),
        csvMoney(Number(p.outboundShippingCost || 0)),
        csvMoney(Number(p.sellPrice)),
        csvMoney(profit),
        p.status === "VENDIDO" || p.isCollected ? "Sí" : "No",
      ]
    })
    rows.push(["", "", `Total (${cashSales.length} ventas)`, "", "", "", "", csvMoney(totalCash), csvMoney(totalProfit), ""])
    cashCsv = csvFile(
      ["Fecha venta", "SKU", "Producto", "Talla", "Precio compra", "Gastos extra", "Envío", "Precio venta", "Beneficio", "Cobrada"],
      rows,
    )
  }

  // --- Resumen ---
  const summaryRows: Cell[][] = [
    [`${quarter}.º trimestre de ${year}`, ""],
    ["Ventas (número)", sales.length],
    ["Total ventas", csvMoney(totalSales)],
    ["Margen REBU (positivo)", csvMoney(totalRebuMargin)],
    ["IVA de ventas estimado", csvMoney(totalVat)],
    ...(cashSales.length
      ? [
          ["Ventas en efectivo (en archivo aparte, número)", cashSales.length],
          ["Total ventas en efectivo", csvMoney(totalCash)],
        ]
      : []),
    ["Compras (número)", purchases.length],
    ["Total compras (IVA incl.)", csvMoney(totalPurchases)],
    ["IVA soportado estimado", csvMoney(totalInputVat)],
    ["Compras sin factura o sin régimen", missingInvoices],
    ["Compras REBU sin justificante", missingProofs],
    ["Estimación generada por el ERP. Los importes de IVA son orientativos y no sustituyen la liquidación.", ""],
  ]
  const summaryCsv = csvFile(["Concepto", "Valor"], summaryRows)

  return {
    files: [
      { name: `${tag}-resumen.csv`, data: summaryCsv },
      { name: `${tag}-ventas.csv`, data: salesCsv },
      { name: `${tag}-compras.csv`, data: purchasesCsv },
      ...(cashCsv ? [{ name: `${tag}-ventas-efectivo.csv`, data: cashCsv }] : []),
    ],
    stats: { sales: sales.length, purchases: purchases.length, cashSales: cashSales.length, missingInvoices, missingProofs },
  }
}

/** Descarga un archivo generado en el navegador. */
export function saveFile(bytes: Uint8Array, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Solo los CSV del trimestre, en un ZIP (lo que descarga un invitado). */
export async function downloadQuarterlyExport(products: any[], year: number, quarter: number) {
  const { createZip } = await import("@/lib/zip")
  const { files, stats } = buildQuarterlyCsvs(products, year, quarter)
  saveFile(createZip(files), `${year}-T${quarter}-csv.zip`, "application/zip")
  return stats
}
