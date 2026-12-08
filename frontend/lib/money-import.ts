import type { AccountKind, Block } from "@/lib/money-api"

/**
 * Importa tu libro «Dinero»: la hoja del año (por ejemplo «2026») y la hoja «PN».
 * - Hoja del año: bloques de categorías con un importe por mes, el ahorro y,
 *   debajo de «Notas», el efectivo y los saldos de cada cuenta.
 * - Hoja PN: patrimonio por año.
 * Se lee en el navegador; al servidor solo llega el resultado.
 */

type Cell = string | number | null

export interface MoneyImport {
  year: number
  accounts: { name: string; kind: AccountKind; balance: number }[]
  categories: { name: string; block: Block }[]
  entries: { category: string; block: Block; month: string; amount: number }[]
  years: { year: number; netWorth: number }[]
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()
const num = (v: Cell): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null
  if (typeof v === "string" && /^[-+]?[\d.,\s€]+$/.test(v.trim())) {
    const n = Number(v.replace(/[€\s.]/g, "").replace(",", "."))
    return Number.isFinite(n) ? n : null
  }
  return null
}

// Nombres bonitos para las cuentas que aparecen en minúsculas en la hoja.
const ACCOUNT_NAMES: Record<string, [string, AccountKind]> = {
  bbva: ["BBVA", "BANCO"], bunq: ["bunq", "BANCO"], icard: ["iCard", "BANCO"], monese: ["Monese", "BANCO"],
  openbank: ["Openbank", "BANCO"], paypal: ["PayPal", "BANCO"], revolut: ["Revolut", "BANCO"],
  traderepublic: ["Trade Republic (efectivo)", "BANCO"], wise: ["Wise", "BANCO"], zen: ["Zen", "BANCO"],
  "revolut mami": ["Revolut Mami", "BANCO"], klarna: ["Klarna", "CREDITO"], paga: ["Paga", "HUCHA"],
}
const titleCase = (s: string) => s.split(" ").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ")

export function parseYearSheet(rows: Cell[][], year: number) {
  const accounts: MoneyImport["accounts"] = []
  const categories: MoneyImport["categories"] = []
  const entries: MoneyImport["entries"] = []
  let block: Block | null = "INGRESOS"
  let inNotes = false
  let cashNext = false

  for (const r of rows.slice(1)) {
    const name = typeof r[0] === "string" ? r[0].trim() : ""
    const key = norm(name)
    if (!inNotes) {
      if (!name) continue
      if (key.startsWith("total ingresos")) { block = "VITALES"; continue }
      if (key.startsWith("total gastos vitales")) { block = "EXTRAORDINARIOS"; continue }
      if (key.startsWith("total gastos extraordinarios")) { block = null; continue }
      if (key === "notas") { inNotes = true; continue }
      if (!block || key.startsWith("ahorro") || key.startsWith("total")) continue
      categories.push({ name, block })
      for (let m = 1; m <= 12; m++) {
        const v = num(r[m])
        if (v && Math.abs(v) >= 0.01) entries.push({ category: name, block, month: `${year}-${String(m).padStart(2, "0")}`, amount: Math.round(Math.abs(v) * 100) / 100 })
      }
      continue
    }
    // Bloque de notas: efectivo y saldos.
    if (key.startsWith("dinero efectivo")) { cashNext = num(r[1]) === null; if (!cashNext) accounts.push({ name: "Efectivo", kind: "EFECTIVO", balance: num(r[1])! }); continue }
    if (cashNext) { const v = num(r[0]); if (v !== null) accounts.push({ name: "Efectivo", kind: "EFECTIVO", balance: v }); cashNext = false; continue }
    if (!name || key.startsWith("dinero") || key === "total") { if (key === "total") break; continue }
    const balance = num(r[1])
    if (balance === null) continue
    const [nice, kind] = ACCOUNT_NAMES[key] ?? [titleCase(name), key.startsWith("viaje") ? "HUCHA" : "BANCO"]
    accounts.push({ name: nice, kind, balance })
  }
  return { accounts, categories, entries }
}

export function parseNetWorthSheet(rows: Cell[][]) {
  const years: MoneyImport["years"] = []
  for (const r of rows.slice(1)) {
    const y = num(r[0]), v = num(r[1])
    if (y && y >= 2000 && y <= 2100 && v !== null) years.push({ year: Math.trunc(y), netWorth: Math.round(v * 100) / 100 })
  }
  return years
}

/** Lee el libro y devuelve lo que se importaría. Usa la hoja del año más reciente. */
export async function readMoneyWorkbook(data: ArrayBuffer): Promise<MoneyImport> {
  const ExcelJS = (await import("exceljs")).default
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(data)
  const sheetRows = (name: string): Cell[][] => {
    const sheet = book.worksheets.find((s) => norm(s.name) === norm(name))
    if (!sheet) return []
    const rows: Cell[][] = []
    sheet.eachRow({ includeEmpty: true }, (row, n) => {
      const cells: Cell[] = []
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        const v = cell.value as unknown
        let out: Cell = null
        if (typeof v === "number" || typeof v === "string") out = v
        else if (v && typeof v === "object" && "result" in (v as object)) {
          const res = (v as { result: unknown }).result
          out = typeof res === "number" || typeof res === "string" ? res : null
        } else if (v && typeof v === "object" && "richText" in (v as object)) out = (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("")
        cells[col - 1] = out
      })
      rows[n - 1] = cells
    })
    return Array.from(rows, (r) => r ?? [])
  }
  const yearSheets = book.worksheets.map((s) => s.name.trim()).filter((n) => /^\d{4}$/.test(n)).map(Number).sort()
  const year = yearSheets[yearSheets.length - 1]
  if (!year) throw new Error("No he encontrado ninguna hoja con el nombre de un año (por ejemplo «2026»).")
  const parsed = parseYearSheet(sheetRows(String(year)), year)
  return { year, ...parsed, years: parseNetWorthSheet(sheetRows("PN")) }
}
