import { calculatePurchaseTax, type PurchaseFiscalRegime } from "./purchase-tax"
import { calculateSaleTax } from "./sale-tax"
import {
  BUSINESS_START_DATE,
  SALE_STATUSES,
  isPersonalSale,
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
  "before-start": "Anterior al alta",
} as const

const MONEY = '#,##0.00 "€"'
const DATE = "dd/mm/yyyy"

const isCash = (p: any) => String(p.sellPlatform || "").toLowerCase() === "efectivo"

// Celda de fecha que Excel muestra como el día de Madrid, sin desfase horario.
function excelDate(value: string | null | undefined) {
  if (!value) return null
  const [y, m, d] = madridDateString(value).split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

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

  const sales = products
    .filter((p) => SALE_STATUSES.includes(p.status) && p.sellPrice != null && inPeriod(p.sellDate))
    .sort((a, b) => +new Date(a.sellDate) - +new Date(b.sellDate))
  // Las compras en devolución no se dan al gestor como compras: se van a recuperar.
  // Se devuelven aparte para avisar de ellas (LEEME del ZIP).
  const inQuarter = products
    .filter((p) => inPeriod(p.purchaseDate))
    .sort((a, b) => +new Date(a.purchaseDate) - +new Date(b.purchaseDate))
  const purchases = inQuarter.filter((p) => p.status !== "DEVOLUCION")
  const returns = inQuarter.filter((p) => p.status === "DEVOLUCION")

  return { sales, purchases, returns }
}

/** Genera el Excel del trimestre y lo devuelve (sin descargarlo). */
export async function buildQuarterlyWorkbook(products: any[], year: number, quarter: number) {
  const { sales, purchases } = quarterlyData(products, year, quarter)
  const ExcelJS = (await import("exceljs")).default
  const book = new ExcelJS.Workbook()
  book.creator = "ERP"
  book.created = new Date()
  // Las hojas salen en el orden en que se crean: el resumen primero.
  const summary = book.addWorksheet("Resumen")

  // --- Ventas ---
  const salesSheet = book.addWorksheet("Ventas", { views: [{ state: "frozen", ySplit: 1 }] })
  salesSheet.columns = [
    { header: "Fecha venta", key: "sellDate", width: 12, style: { numFmt: DATE } },
    { header: "Fecha devengo", key: "accrualDate", width: 13, style: { numFmt: DATE } },
    { header: "Nº factura", key: "invoice", width: 11 },
    { header: "SKU", key: "sku", width: 14 },
    { header: "Producto", key: "name", width: 36 },
    { header: "Talla", key: "size", width: 8 },
    { header: "Plataforma", key: "platform", width: 14 },
    { header: "Medio de cobro", key: "payment", width: 15 },
    { header: "Precio venta", key: "sellPrice", width: 13, style: { numFmt: MONEY } },
    { header: "Precio compra", key: "purchasePrice", width: 13, style: { numFmt: MONEY } },
    { header: "Régimen venta", key: "regime", width: 16 },
    { header: "Destino", key: "destination", width: 15 },
    { header: "Margen REBU", key: "rebuMargin", width: 13, style: { numFmt: MONEY } },
    { header: "IVA estimado", key: "vat", width: 13, style: { numFmt: MONEY } },
    { header: "Cobrado", key: "collected", width: 9 },
    { header: "Observaciones", key: "notes", width: 40 },
  ]

  let totalSales = 0
  let totalRebuMargin = 0
  let totalVat = 0
  for (const p of sales) {
    const cash = isCash(p)
    const tax = cash ? null : calculateSaleTax(p, false)
    const isRebu = p.fiscalRegime === "REBU"
    const margin = isRebu ? round(Math.max(0, Number(p.sellPrice) - Number(p.purchasePrice || 0))) : null
    const notes = cash
      ? "Cobro en efectivo, sin régimen de venta asignado"
      : !p.fiscalRegime
        ? "Falta el régimen de venta"
        : !tax
          ? "Falta el régimen de compra para estimar el IVA"
          : ""

    totalSales += Number(p.sellPrice)
    if (margin != null) totalRebuMargin += margin
    if (tax) totalVat += tax.vat

    salesSheet.addRow({
      sellDate: excelDate(p.sellDate),
      accrualDate: excelDate(p.accrualDate),
      invoice: p.saleInvoices?.[0]?.fullNumber ?? "",
      sku: p.sku,
      name: p.name,
      size: p.size,
      platform: p.sellPlatform || "",
      payment: cash ? "Efectivo" : "Plataforma / transferencia",
      sellPrice: Number(p.sellPrice),
      purchasePrice: Number(p.purchasePrice || 0),
      regime: SALE_REGIME_LABELS[p.fiscalRegime] || "",
      destination: DESTINATION_LABELS[p.exportDestination] || "",
      rebuMargin: margin,
      vat: tax ? round(tax.vat) : null,
      collected: p.status === "VENDIDO" || p.isCollected ? "Sí" : "No",
      notes,
    })
  }

  // --- Compras ---
  const purchasesSheet = book.addWorksheet("Compras", { views: [{ state: "frozen", ySplit: 1 }] })
  purchasesSheet.columns = [
    { header: "Fecha compra", key: "purchaseDate", width: 12, style: { numFmt: DATE } },
    { header: "SKU", key: "sku", width: 14 },
    { header: "Producto", key: "name", width: 36 },
    { header: "Talla", key: "size", width: 8 },
    { header: "Proveedor", key: "supplier", width: 18 },
    { header: "Precio (IVA incl.)", key: "price", width: 15, style: { numFmt: MONEY } },
    { header: "Régimen compra", key: "regime", width: 18 },
    { header: "Tipo IVA", key: "rate", width: 9 },
    { header: "Base imponible", key: "base", width: 14, style: { numFmt: MONEY } },
    { header: "IVA soportado", key: "vat", width: 13, style: { numFmt: MONEY } },
    { header: "Gastos extra", key: "extra", width: 12, style: { numFmt: MONEY } },
    { header: "Factura / justificante", key: "invoice", width: 28 },
    { header: "Pagado", key: "paid", width: 8 },
  ]

  let totalPurchases = 0
  let totalInputVat = 0
  let missingInvoices = 0
  let missingProofs = 0
  for (const p of purchases) {
    const price = Number(p.purchasePrice || 0)
    const regime = p.purchaseFiscalRegime as PurchaseFiscalRegime | null
    const tax = regime && regime !== "REBU" ? calculatePurchaseTax(price, regime, p.purchaseVatRate) : null
    const invoice = purchaseInvoiceStatus(p)
    if (invoice === "missing" || invoice === "no-regime") missingInvoices++
    if (invoice === "missing-proof") missingProofs++

    totalPurchases += price
    if (tax?.isValid) totalInputVat += tax.vat

    const row = purchasesSheet.addRow({
      purchaseDate: excelDate(p.purchaseDate),
      sku: p.sku,
      name: p.name,
      size: p.size,
      supplier: p.supplier || "",
      price,
      regime: PURCHASE_REGIME_LABELS[regime ?? ""] || "",
      rate: tax?.isValid ? `${tax.rate} %` : "",
      base: tax?.isValid ? tax.netPrice : null,
      vat: tax?.isValid ? tax.vat : null,
      extra: Number(p.additionalPrice || 0),
      invoice: invoice === "ok" && regime === "REBU" ? "Sí (justificante)" : INVOICE_LABELS[invoice],
      paid: p.isPaid ? "Sí" : "No",
    })
    if (invoice === "missing" || invoice === "no-regime" || invoice === "missing-proof") {
      row.getCell("invoice").font = { bold: true, color: { argb: "FFC00000" } }
    }
  }

  // --- Resumen ---
  summary.columns = [
    { key: "label", width: 42 },
    { key: "value", width: 16 },
  ]
  const addSummary = (label: string, value: number | string, money = true) => {
    const row = summary.addRow({ label, value })
    if (money && typeof value === "number") row.getCell("value").numFmt = MONEY
    return row
  }
  summary.addRow({ label: `${quarter}.º trimestre de ${year}` }).font = { bold: true, size: 14 }
  summary.addRow({})
  addSummary("Ventas (número)", sales.length, false)
  addSummary("Total ventas", round(totalSales))
  addSummary("Margen REBU (positivo)", round(totalRebuMargin))
  addSummary("IVA de ventas estimado", round(totalVat))
  summary.addRow({})
  addSummary("Compras (número)", purchases.length, false)
  addSummary("Total compras (IVA incl.)", round(totalPurchases))
  addSummary("IVA soportado estimado", round(totalInputVat))
  const missingRow = addSummary("Compras sin factura o sin régimen", missingInvoices, false)
  if (missingInvoices > 0) missingRow.getCell("value").font = { bold: true, color: { argb: "FFC00000" } }
  const proofRow = addSummary("Compras REBU sin justificante", missingProofs, false)
  if (missingProofs > 0) proofRow.getCell("value").font = { bold: true, color: { argb: "FFC00000" } }
  summary.addRow({})
  summary.addRow({
    label: "Estimación generada por el ERP. Los importes de IVA son orientativos y no sustituyen la liquidación.",
  }).font = { italic: true, color: { argb: "FF666666" } }

  for (const sheet of [salesSheet, purchasesSheet]) {
    sheet.getRow(1).font = { bold: true }
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columnCount } }
  }
  const buffer = await book.xlsx.writeBuffer()
  return {
    bytes: new Uint8Array(buffer as ArrayBuffer),
    fileName: `${year}-T${quarter}-ventas-y-compras.xlsx`,
    stats: { sales: sales.length, purchases: purchases.length, missingInvoices, missingProofs },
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

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

/** Solo el Excel del trimestre (lo que descarga un invitado). */
export async function downloadQuarterlyExport(products: any[], year: number, quarter: number) {
  const { bytes, fileName, stats } = await buildQuarterlyWorkbook(products, year, quarter)
  saveFile(bytes, fileName, XLSX_TYPE)
  return stats
}
