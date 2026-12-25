import { apiFetch, describeApiError } from "@/lib/api"
import { supabase } from "@/lib/supabase"
import { loadLogoBytes } from "@/lib/branding"
import { notify } from "@/components/feedback"

/* Facturas de venta: emisión (backend), PDF (navegador) y almacén (Supabase). */

export type InvoiceType = "SIMPLIFICADA" | "COMPLETA"

export interface SaleInvoice {
  id: string
  series: string
  number: number
  fullNumber: string
  type: InvoiceType
  issueDate: string
  operationDate: string
  productId: string
  description: string
  sku: string | null
  size: string | null
  quantity: number
  total: number
  fiscalRegime: string
  exportDestination: string | null
  vatRate: number | null
  baseAmount: number | null
  vatAmount: number | null
  paymentMethod: string | null
  platform: string | null
  buyerName: string | null
  buyerTaxId: string | null
  buyerAddress: string | null
  buyerCountry: string | null
  issuerName: string
  issuerTaxId: string
  issuerAddress: string
  pdfPath: string | null
}

/** Lo que trae cada producto de /products: solo el número, sin datos personales. */
export interface InvoiceSummary {
  id: string
  fullNumber: string
  type: InvoiceType
  pdfPath: string | null
}

export interface Buyer {
  name: string
  taxId: string
  address: string
  country: string
}

const BUCKET = "invoices"

/** Mensaje del backend (400/409/503) o, si no lo hay, uno genérico. */
async function apiError(res: Response): Promise<Error> {
  try {
    const body = (await res.json()) as { message?: string | string[] }
    const message = Array.isArray(body.message) ? body.message.join(" ") : body.message
    if (message && res.status !== 401 && res.status !== 403) return new Error(message)
  } catch {
    // sin cuerpo JSON
  }
  return new Error(describeApiError(res.status))
}

async function postJson<T>(path: string, body: unknown, method = "POST"): Promise<T> {
  const res = await apiFetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw await apiError(res)
  return (await res.json()) as T
}

export async function fetchInvoice(id: string): Promise<SaleInvoice> {
  const res = await apiFetch(`/invoices/${id}`)
  if (!res.ok) throw await apiError(res)
  return (await res.json()) as SaleInvoice
}

export function issueInvoice(input: {
  productId: string
  type: InvoiceType
  fiscalRegime?: string
  exportDestination?: string
  buyer?: Buyer
}) {
  return postJson<SaleInvoice>("/invoices", input)
}

/** Registra una factura hecha fuera de la app (plantilla manual, etc.). Su PDF se sube después. */
export function registerManualInvoice(input: {
  productId: string
  type: InvoiceType
  number: number
  issueDate: string
  operationDate: string
  total?: number
  fiscalRegime?: string
  exportDestination?: string
  buyer?: Buyer
}) {
  return postJson<SaleInvoice>("/invoices/manual", input)
}

export function issueInvoiceBatch(
  items: { productId: string; fiscalRegime?: string; type?: InvoiceType; buyer?: Buyer }[],
) {
  return postJson<SaleInvoice[]>("/invoices/batch", { items })
}

// --- PDF ----------------------------------------------------------------------

const REGIME_TEXT: Record<string, string> = {
  REBU: "Régimen especial de los bienes usados",
  INTRACOMUNITARIA: "Entrega intracomunitaria exenta (art. 25 de la Ley 37/1992 del IVA)",
  EXPORTACION: "Exportación exenta (art. 21 de la Ley 37/1992 del IVA)",
  NO_SUJETA: "Operación no sujeta al IVA español (arts. 69 y 70 de la Ley 37/1992 del IVA)",
}

// Talla y referencia sin contenido real («OS», «-»…) no se imprimen.
const EMPTY_DETAIL = /^(-+|os|o\/s|one size|talla única|n\/a)$/i
const detail = (v: string | null | undefined) => (v && !EMPTY_DETAIL.test(v.trim()) ? v.trim() : "")

const EUROS = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" })
const money = (n: number) => EUROS.format(n)

const dateEs = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}/${y}`
}

/** Logo opcional para la cabecera (JPG o PNG). */
export interface InvoiceLogo {
  bytes: Uint8Array
  type: "jpg" | "png"
}

/** Genera el PDF de una factura a partir de la copia guardada al emitirla. */
export async function buildInvoicePdf(
  invoices: SaleInvoice[],
  options: { logo?: InvoiceLogo } = {},
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib")
  const doc = await PDFDocument.create()
  const logo = options.logo
    ? options.logo.type === "png"
      ? await doc.embedPng(options.logo.bytes)
      : await doc.embedJpg(options.logo.bytes)
    : null
  const LOGO_SIZE = 58
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const grey = rgb(0.4, 0.4, 0.4)
  const line = rgb(0.85, 0.85, 0.85)
  doc.setTitle(invoices.length === 1 ? `Factura ${invoices[0].fullNumber}` : "Facturas")
  doc.setCreator("ERP")

  for (const inv of invoices) {
    const page = doc.addPage([595.28, 841.89]) // A4
    const left = 50
    const right = 545
    let y = 790

    const text = (s: string, x: number, size = 10, f = font, color = rgb(0, 0, 0)) =>
      page.drawText(s, { x, y, size, font: f, color })
    const textRight = (s: string, x: number, size = 10, f = font) =>
      page.drawText(s, { x: x - f.widthOfTextAtSize(s, size), y, size, font: f })
    const wrap = (s: string, width: number, size = 10, f = font) => {
      const words = s.split(/\s+/)
      const lines: string[] = []
      let current = ""
      for (const w of words) {
        const next = current ? `${current} ${w}` : w
        if (f.widthOfTextAtSize(next, size) > width && current) {
          lines.push(current)
          current = w
        } else current = next
      }
      if (current) lines.push(current)
      return lines
    }

    // Cabecera: logo (si lo hay) y título a su derecha
    let titleX = left
    if (logo) {
      page.drawImage(logo, { x: left, y: 806 - LOGO_SIZE, width: LOGO_SIZE, height: LOGO_SIZE })
      titleX = left + LOGO_SIZE + 14
    }
    text(inv.type === "COMPLETA" ? "FACTURA" : "FACTURA SIMPLIFICADA", titleX, 18, bold)
    textRight(`Nº ${inv.fullNumber}`, right, 14, bold)
    y -= 22
    textRight(`Fecha de expedición: ${dateEs(inv.issueDate)}`, right, 10)
    y -= 14
    if (inv.operationDate.slice(0, 10) !== inv.issueDate.slice(0, 10)) {
      textRight(`Fecha de la operación: ${dateEs(inv.operationDate)}`, right, 10)
    }

    // Emisor y destinatario
    y = 715
    text("EMISOR", left, 8, bold, grey)
    if (inv.type === "COMPLETA") text("DESTINATARIO", 320, 8, bold, grey)
    y -= 14
    const issuerLines = [inv.issuerName, `NIF: ${inv.issuerTaxId}`, ...wrap(inv.issuerAddress, 240)]
    const buyerLines =
      inv.type === "COMPLETA"
        ? [
            inv.buyerName ?? "",
            `NIF: ${inv.buyerTaxId ?? ""}`,
            ...wrap(inv.buyerAddress ?? "", 225),
            inv.buyerCountry ?? "",
          ]
        : []
    const blockTop = y
    issuerLines.forEach((l, i) => {
      y = blockTop - i * 14
      text(l, left, 10, i === 0 ? bold : font)
    })
    buyerLines.forEach((l, i) => {
      y = blockTop - i * 14
      text(l, 320, 10, i === 0 ? bold : font)
    })
    y = blockTop - Math.max(issuerLines.length, buyerLines.length) * 14 - 30

    // Conceptos
    page.drawLine({ start: { x: left, y: y + 14 }, end: { x: right, y: y + 14 }, color: line })
    text("Descripción", left, 9, bold, grey)
    textRight("Cant.", 420, 9, bold)
    textRight("Importe", right, 9, bold)
    y -= 8
    page.drawLine({ start: { x: left, y }, end: { x: right, y }, color: line })
    y -= 18
    const size = detail(inv.size)
    const sku = detail(inv.sku)
    const details = [size && `Talla ${size}`, sku && `Ref. ${sku}`].filter(Boolean).join(" · ")
    const descLines = wrap(inv.description, 320)
    descLines.forEach((l, i) => {
      text(l, left, 10)
      if (i === 0) {
        textRight(String(inv.quantity), 420, 10)
        textRight(money(inv.total), right, 10)
      }
      y -= 14
    })
    if (details) {
      text(details, left, 9, font, grey)
      y -= 14
    }
    y -= 6
    page.drawLine({ start: { x: left, y: y + 6 }, end: { x: right, y: y + 6 }, color: line })

    // Totales
    y -= 16
    const totalRow = (label: string, value: string, f = font, size = 10) => {
      textRight(label, 440, size, f)
      textRight(value, right, size, f)
      y -= 16
    }
    if (inv.fiscalRegime === "REBU" || inv.fiscalRegime === "NO_SUJETA") {
      totalRow("Total", money(inv.total), bold, 12)
    } else if (inv.type === "SIMPLIFICADA" && inv.vatRate) {
      totalRow(`Tipo de IVA aplicado: ${inv.vatRate} % (IVA incluido)`, "")
      totalRow("Total", money(inv.total), bold, 12)
    } else {
      totalRow("Base imponible", money(inv.baseAmount ?? inv.total))
      totalRow(`IVA ${inv.vatRate ?? 0} %`, money(inv.vatAmount ?? 0))
      totalRow("Total", money(inv.total), bold, 12)
    }

    // Menciones obligatorias y pago
    y -= 14
    const mention = REGIME_TEXT[inv.fiscalRegime]
    if (mention) {
      for (const l of wrap(mention, right - left, 10, bold)) {
        text(l, left, 10, bold)
        y -= 14
      }
      if (inv.fiscalRegime === "REBU") {
        text("El IVA está incluido en el precio y no se desglosa.", left, 9, font, grey)
        y -= 14
      }
    }
    y -= 10
    const payment = [inv.paymentMethod && `Medio de pago: ${inv.paymentMethod}`, inv.platform && `Plataforma: ${inv.platform}`]
      .filter(Boolean)
      .join("   ·   ")
    if (payment) text(payment, left, 9, font, grey)
  }

  return doc.save()
}

// --- Logo ---------------------------------------------------------------------

/** Logo subido desde la web (menú del perfil › Logo). Sin logo, la factura sale sin él. */
const loadLogo = (): Promise<InvoiceLogo | undefined> => loadLogoBytes()

// --- Almacén ------------------------------------------------------------------

/** Genera el PDF, lo sube a ventas/<número>-<id>.pdf y lo enlaza a la factura (una vez). */
export async function storeInvoicePdf(invoice: SaleInvoice): Promise<SaleInvoice> {
  if (invoice.pdfPath) return invoice
  // El id evita choques si un número se reutiliza tras borrar una factura.
  const path = `ventas/${invoice.fullNumber}-${invoice.id}.pdf`
  const bytes = await buildInvoicePdf([invoice], { logo: await loadLogo() })
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, new Blob([bytes as BlobPart], { type: "application/pdf" }), { upsert: false })
  // Si ya existe (un intento anterior subió el archivo pero no llegó a enlazarlo),
  // se enlaza el existente: se generó con los mismos datos.
  if (error && !/exists|duplicate/i.test(error.message)) {
    throw new Error(`No se ha podido guardar el PDF de ${invoice.fullNumber}: ${error.message}`)
  }
  return postJson<SaleInvoice>(`/invoices/${invoice.id}/pdf`, { pdfPath: path }, "PATCH")
}

/**
 * Sube un PDF hecho a mano como el de una factura. Si ya tenía uno, lo sustituye
 * (mismo número, mismos datos: solo cambia el documento). Devuelve la ruta.
 */
export async function uploadInvoicePdf(
  invoice: Pick<SaleInvoice, "id" | "fullNumber" | "pdfPath">,
  file: File,
): Promise<string> {
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    throw new Error("El archivo tiene que ser un PDF.")
  }
  if (file.size > 10 * 1024 * 1024) throw new Error("El PDF no puede pasar de 10 MB.")
  const path = invoice.pdfPath ?? `ventas/${invoice.fullNumber}-${invoice.id}.pdf`
  if (invoice.pdfPath) {
    const { error } = await supabase.storage.from(BUCKET).remove([path])
    if (error) throw new Error(`No se ha podido quitar el PDF anterior: ${error.message}`)
  }
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { upsert: false, contentType: "application/pdf" })
  if (error) throw new Error(`No se ha podido subir el PDF de ${invoice.fullNumber}: ${error.message}`)
  if (!invoice.pdfPath) await postJson<SaleInvoice>(`/invoices/${invoice.id}/pdf`, { pdfPath: path }, "PATCH")
  return path
}

/**
 * Borra una factura y su PDF. Devuelve el texto para avisar al usuario.
 * Si era la última de su serie, el número se reutilizará.
 */
export async function deleteInvoice(id: string): Promise<string> {
  const res = await apiFetch(`/invoices/${id}`, { method: "DELETE" })
  if (!res.ok) throw await apiError(res)
  const result = (await res.json()) as {
    fullNumber: string
    pdfPath: string | null
    numberReused: boolean
    lastNumber: string | null
    unlinked?: number
  }
  let note = result.numberReused
    ? `La factura ${result.fullNumber} se ha borrado. La siguiente que emitas usará ese mismo número.`
    : `La factura ${result.fullNumber} se ha borrado. Como no era la última de la serie (la última es ${result.lastNumber}), queda un hueco en la numeración.`
  if (result.unlinked) note += `\n${result.unlinked} artículo(s) que estaban incluidos en ella se han desvinculado.`
  if (result.pdfPath) {
    const { data, error } = await supabase.storage.from(BUCKET).remove([result.pdfPath])
    if (error || !data?.length) note += "\nSu PDF no se ha podido borrar del almacén."
  }
  return note
}

export type SaleInvoiceWithLinks = SaleInvoice & { linkedProducts: { id: string; name: string }[] }

/** Todas las facturas de venta, con los artículos incluidos en cada una. */
export async function fetchSaleInvoices(): Promise<SaleInvoiceWithLinks[]> {
  const res = await apiFetch("/invoices")
  if (!res.ok) throw await apiError(res)
  return (await res.json()) as SaleInvoiceWithLinks[]
}

/** Incluye otro artículo de la misma venta en una factura existente. */
export function linkProductToInvoice(invoiceId: string, productId: string) {
  return postJson<{ linked: boolean; fullNumber: string }>(`/invoices/${invoiceId}/link`, { productId })
}

/** Saca un artículo de la factura en la que estaba incluido. */
export async function unlinkProductFromInvoice(productId: string) {
  const res = await apiFetch(`/invoices/link/${productId}`, { method: "DELETE" })
  if (!res.ok) throw await apiError(res)
}

/** Abre el PDF guardado de una factura (enlace temporal de 10 minutos). */
export async function openInvoicePdf(summary: Pick<InvoiceSummary, "id" | "pdfPath">) {
  const tab = window.open("", "_blank")
  try {
    let path = summary.pdfPath
    if (!path) path = (await storeInvoicePdf(await fetchInvoice(summary.id))).pdfPath
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path!, 600)
    if (error || !data?.signedUrl) throw new Error(error?.message || "No se ha podido abrir la factura.")
    if (tab) tab.location.href = data.signedUrl
    else window.location.href = data.signedUrl
  } catch (err) {
    tab?.close()
    notify(err instanceof Error ? err.message : "No se ha podido abrir la factura.", "error")
  }
}

/** Descarga un único PDF con varias facturas (para imprimir o archivar). */
export async function downloadInvoicesPdf(invoices: SaleInvoice[], fileName: string) {
  const bytes = await buildInvoicePdf(invoices, { logo: await loadLogo() })
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }))
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
