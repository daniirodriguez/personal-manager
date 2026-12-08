/**
 * Importa las hojas «Cuentas» de tus Excel (Tickets.xlsx e Inventario.xlsx).
 * Se lee en el navegador; el servidor recibe el resultado y cifra los secretos.
 * Las columnas IP y proxies se ignoran.
 */

type Cell = string | number | null

export interface ImportHolder { ref: string; name: string; relation?: string }
export interface ImportLine { ref: string; device: string; phone?: string; pin?: string; puk?: string; notes?: string; holderRef?: string }
export interface ImportCard { ref: string; bank: string; number?: string; expiry?: string; cvv?: string; holderRef?: string }
export interface ImportAccount {
  type: "ENTRADAS" | "AMAZON" | "RAFFLES" | "VENTA" | "OTRA"
  platform: string
  email: string
  password?: string
  address?: string
  notes?: string
  holderRef?: string
  lineRef?: string
  cardRef?: string
}
export interface ImportPayload { holders: ImportHolder[]; lines: ImportLine[]; cards: ImportCard[]; accounts: ImportAccount[] }

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const CARD = /^[\d ]{13,23}$/
const EXPIRY = /^(\d{1,2})\s*\/\s*(\d{2}|\d{4})$/
const BANKS = ["bunq", "wise", "icard", "revolut", "n26", "bbva", "santander", "caixa", "openbank", "ing", "sabadell", "unicaja", "myinvestor", "vivid", "paypal"]

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase()
const text = (v: Cell): string => {
  if (v == null) return ""
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v)
  return String(v).trim()
}
const pad = (v: string, len: number) => (/^\d+$/.test(v) && v.length < len ? v.padStart(len, "0") : v)
const expiry = (v: string) => {
  const m = EXPIRY.exec(v)
  return m ? `${m[1].padStart(2, "0")}/${m[2].slice(-2)}` : undefined
}
const looksLikePassword = (v: string) => /^\S{6,}$/.test(v) && !EMAIL.test(v) && /\d/.test(v) && /[A-Za-z]/.test(v)

export class AccountsImporter {
  private holders = new Map<string, ImportHolder>()
  private lines = new Map<string, ImportLine>()
  private cards = new Map<string, ImportCard>()
  private accounts: ImportAccount[] = []
  private n = 0

  private ref(prefix: string) {
    return `${prefix}${++this.n}`
  }

  private holder(name?: string, surname?: string): string | undefined {
    const first = (name ?? "").trim()
    if (!first) return undefined
    const last = (surname ?? "").trim()
    // Mismo titular aunque cambie el segundo apellido: nombre + primer apellido.
    const key = norm(`${first} ${last.split(/\s+/)[0] ?? ""}`)
    let h = this.holders.get(key)
    if (!h) {
      h = { ref: this.ref("h"), name: [first, last].filter(Boolean).join(" "), relation: this.holders.size === 0 ? "Tú" : "Familiar" }
      this.holders.set(key, h)
    }
    return h.ref
  }

  private line(device: string, phone?: string, pin?: string, puk?: string, holderRef?: string, notes?: string): string | undefined {
    if (!device && !phone) return undefined
    const key = norm(phone || device)
    let l = this.lines.get(key)
    if (!l) {
      l = { ref: this.ref("l"), device: device || "Sin indicar", phone: phone || undefined, holderRef }
      this.lines.set(key, l)
    }
    if (pin && !l.pin) l.pin = pad(pin, 4)
    if (puk && !l.puk) l.puk = pad(puk, 8)
    if (notes) l.notes = [l.notes, notes].filter(Boolean).join(" · ")
    return l.ref
  }

  private card(number?: string, exp?: string, cvv?: string, holderRef?: string, bank?: string): string | undefined {
    const digits = (number ?? "").replace(/\D/g, "")
    if (digits.length < 12) return undefined
    let c = this.cards.get(digits)
    if (!c) {
      c = { ref: this.ref("c"), bank: bank || "Sin indicar", number: digits, holderRef }
      this.cards.set(digits, c)
    }
    if (exp && !c.expiry) c.expiry = expiry(exp)
    if (cvv && !c.cvv) c.cvv = pad(cvv, 3)
    if (bank && c.bank === "Sin indicar") c.bank = bank
    return c.ref
  }

  /** Hoja «cuentas» de Tickets.xlsx: una fila por cuenta, con cabecera. */
  addTicketsSheet(rows: Cell[][]) {
    const headerIdx = rows.findIndex((r) => r.some((c) => norm(text(c)) === "plataforma"))
    if (headerIdx < 0) return
    const head = rows[headerIdx].map((c) => norm(text(c)))
    const col = (name: string) => head.indexOf(name)
    const get = (r: Cell[], name: string) => (col(name) >= 0 ? text(r[col(name)]) : "")
    for (const r of rows.slice(headerIdx + 1)) {
      const email = get(r, "email")
      const platform = get(r, "plataforma")
      if (!EMAIL.test(email) || !platform) continue
      const holderRef = this.holder(get(r, "nombre"), get(r, "apellidos"))
      const lineRef = this.line(get(r, "dispositivo"), get(r, "num"), get(r, "pin"), undefined, holderRef)
      const cardRef = this.card(get(r, "tarjeta"), get(r, "caducidad"), get(r, "cvv"), holderRef)
      const address = [get(r, "direccion"), get(r, "cp")].filter(Boolean).join(", ")
      this.accounts.push({
        type: "ENTRADAS",
        platform,
        email,
        password: get(r, "contrasena") || undefined,
        address: address || undefined,
        holderRef,
        lineRef,
        cardRef,
      })
    }
  }

  /**
   * Hoja «Cuentas» de Inventario.xlsx: bloques seguidos (dispositivos,
   * AMAZON, RAFFLES…). Cada bloque empieza por un título en mayúsculas.
   */
  addInventorySheet(rows: Cell[][]) {
    let block = ""
    let devHead: string[] | null = null
    for (const raw of rows) {
      const r = raw.map(text)
      const values = r.filter(Boolean)
      if (!values.length) continue
      const first = norm(values[0])
      if (first === "dispositivo") {
        block = "dispositivos"
        devHead = r.map(norm)
        continue
      }
      if (!EMAIL.test(values[0]) && values[0] === values[0].toUpperCase() && /^[A-ZÁÉÍÓÚÑ ]{3,}$/.test(values[0])) {
        block = values[0].trim()
        continue
      }
      if (block === "dispositivos" && devHead) {
        const get = (name: string) => (devHead!.indexOf(name) >= 0 ? r[devHead!.indexOf(name)] : "")
        const email = get("email")
        const lineRef = this.line(get("dispositivo"), get("num"), get("pin"), get("puk"), undefined, email ? `Correo: ${email}` : undefined)
        this.card(get("tarjeta"), get("caducidad"), get("cvv"))
        void lineRef
        continue
      }
      if (!EMAIL.test(values[0])) continue
      this.addLooseRow(values, block)
    }
  }

  /** Fila de un bloque sin columnas fijas: correo, [contraseña], nombre, apellidos, dirección, tarjeta, caducidad, CVV… */
  private addLooseRow(values: string[], block: string) {
    const [email, ...rest] = values
    let password: string | undefined
    const words: string[] = []
    const banks: string[] = []
    const extra: string[] = []
    const cardsFound: { number: string; exp?: string; cvv?: string }[] = []
    rest.forEach((v, i) => {
      const current = cardsFound[cardsFound.length - 1]
      if (CARD.test(v) && v.replace(/\D/g, "").length >= 13) cardsFound.push({ number: v })
      else if (current && !current.exp && EXPIRY.test(v)) current.exp = v
      else if (current && current.exp && !current.cvv && /^\d{3,4}$/.test(v)) current.cvv = v
      else if (i === 0 && looksLikePassword(v)) password = v
      else if (BANKS.some((b) => norm(v).startsWith(b))) banks.push(v)
      else if (words.length < 3) words.push(v)
      else extra.push(v)
    })
    const [name, surname, address] = words
    const holderRef = this.holder(name, surname)
    const cardRefs = cardsFound.map((c) => this.card(c.number, c.exp, c.cvv, holderRef, banks[0]))
    const kind = norm(block)
    const type = kind.startsWith("amazon") ? "AMAZON" : kind.startsWith("raffle") ? "RAFFLES" : "OTRA"
    const notes = [banks.length ? `Pago: ${banks.join(", ")}` : "", cardRefs.length > 1 ? `${cardRefs.length} tarjetas` : "", ...extra]
      .filter(Boolean)
      .join(" · ")
    this.accounts.push({
      type,
      platform: type === "AMAZON" ? "Amazon" : type === "RAFFLES" ? "Raffles" : block || "Otra",
      email,
      password,
      address,
      notes: notes || undefined,
      holderRef,
      cardRef: cardRefs[0],
    })
  }

  result(): ImportPayload {
    return {
      holders: [...this.holders.values()],
      lines: [...this.lines.values()],
      cards: [...this.cards.values()],
      accounts: this.accounts,
    }
  }
}

/** Lee un archivo .xlsx y añade sus hojas «Cuentas» al importador. Devuelve las hojas usadas. */
export async function readAccountsWorkbook(importer: AccountsImporter, data: ArrayBuffer): Promise<string[]> {
  const ExcelJS = (await import("exceljs")).default
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(data)
  const used: string[] = []
  book.eachSheet((sheet) => {
    if (norm(sheet.name) !== "cuentas") return
    const rows: Cell[][] = []
    sheet.eachRow({ includeEmpty: true }, (row) => {
      const cells: Cell[] = []
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        const v = cell.value as unknown
        let out: Cell = null
        if (v == null) out = null
        else if (typeof v === "number" || typeof v === "string") out = v
        else if (v instanceof Date) out = `${String(v.getMonth() + 1).padStart(2, "0")}/${String(v.getFullYear()).slice(-2)}`
        else if (typeof v === "object" && "text" in (v as object)) out = String((v as { text: unknown }).text)
        else if (typeof v === "object" && "result" in (v as object)) out = (v as { result: Cell }).result ?? null
        else if (typeof v === "object" && "richText" in (v as object)) out = (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("")
        else out = String(v)
        cells[col - 1] = out
      })
      rows.push(cells)
    })
    // La hoja de Tickets tiene columna «Plataforma»; la de Inventario, bloques.
    if (rows.some((r) => r.some((c) => typeof c === "string" && norm(c) === "plataforma"))) importer.addTicketsSheet(rows)
    else importer.addInventorySheet(rows)
    used.push(sheet.name)
  })
  return used
}
