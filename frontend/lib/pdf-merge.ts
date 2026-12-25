import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib"

/* Une facturas (PDF o imagen) en un solo PDF con un índice al principio. */

const A4: [number, number] = [595.28, 841.89]
const PARALLEL = 4

export type Progress = (text: string) => void

export interface Item {
  /** Línea del índice. */
  title: string
  /** Texto a la derecha (importe). */
  amount?: string
  /** Ruta en el almacén, si tiene archivo. */
  path?: string | null
  /** Motivo por el que no entra en el PDF. */
  missing?: string
}

export const dateEs = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/")
const EUROS = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" })
export const money = (n: number) => EUROS.format(n)

// Helvetica solo sabe escribir caracteres de Europa occidental: el resto se sustituye.
const safe = (s: string) =>
  s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF\u20AC\u2013\u2014\u2026\u2022]/g, "?")

function fit(text: string, font: PDFFont, size: number, width: number) {
  let s = safe(text)
  if (font.widthOfTextAtSize(s, size) <= width) return s
  while (s.length > 1 && font.widthOfTextAtSize(s + "…", size) > width) s = s.slice(0, -1)
  return s + "…"
}

/** Ejecuta las tareas de `limit` en `limit`, conservando el orden de los resultados. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

const isPdf = (b: Uint8Array) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46
const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
const isJpg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff

/** Otros formatos de imagen (WebP, HEIC en Safari…) se pasan a JPEG con el navegador. */
async function toJpeg(bytes: Uint8Array): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]))
  const canvas = document.createElement("canvas")
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0)
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.9))
  if (!blob) throw new Error("formato de archivo no admitido")
  return new Uint8Array(await blob.arrayBuffer())
}

/** PDF protegido (cifrado): se puede abrir y leer, pero no copiar sus páginas tal cual. */
function isEncryptedPdf(bytes: Uint8Array) {
  return /\/Encrypt[\s<\/]/.test(new TextDecoder("latin1").decode(bytes))
}

/**
 * Dibuja cada página de un PDF protegido como imagen y la añade. pdf-lib no
 * descifra (las páginas saldrían en blanco); pdf.js sí, como cualquier visor.
 */
async function appendAsImages(out: PDFDocument, bytes: Uint8Array): Promise<number> {
  const pdfjs = await import("pdfjs-dist")
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString()
  }
  const task = pdfjs.getDocument({ data: bytes.slice() })
  const doc = await task.promise
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const size = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: 2 }) // el doble de resolución, para que se lea bien
      const canvas = document.createElement("canvas")
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const ctx = canvas.getContext("2d")!
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvas, canvasContext: ctx, viewport }).promise
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.88))
      if (!blob) throw new Error("no se ha podido dibujar la página")
      const image = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()))
      const outPage = out.addPage([size.width, size.height])
      outPage.drawImage(image, { x: 0, y: 0, width: size.width, height: size.height })
    }
    return doc.numPages
  } finally {
    await task.destroy()
  }
}

/** Añade un documento al PDF y devuelve cuántas páginas ocupa. */
async function append(out: PDFDocument, bytes: Uint8Array): Promise<number> {
  if (isPdf(bytes) && isEncryptedPdf(bytes)) return appendAsImages(out, bytes)
  if (isPdf(bytes)) {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true })
    const pages = await out.copyPages(src, src.getPageIndices())
    pages.forEach((p) => out.addPage(p))
    return pages.length
  }
  const image = isPng(bytes) ? await out.embedPng(bytes) : await out.embedJpg(isJpg(bytes) ? bytes : await toJpeg(bytes))
  const page = out.addPage(A4)
  const margin = 36
  const scale = Math.min((A4[0] - margin * 2) / image.width, (A4[1] - margin * 2) / image.height, 1)
  const w = image.width * scale
  const h = image.height * scale
  page.drawImage(image, { x: (A4[0] - w) / 2, y: (A4[1] - h) / 2, width: w, height: h })
  return 1
}

/**
 * Une los documentos en un PDF con índice. Los archivos repetidos (dos compras
 * con la misma factura) se incluyen una vez. Devuelve el PDF y los problemas.
 */
export async function buildMergedPdf(
  heading: string,
  items: Item[],
  load: (path: string) => Promise<Uint8Array>,
  onProgress: Progress,
  label: string,
) {
  const body = await PDFDocument.create()
  const problems: string[] = []
  const startByPath = new Map<string, number>()
  const rows: { title: string; amount?: string; page?: number; note?: string }[] = []

  // 1. Descarga en paralelo (de 4 en 4).
  const unique = [...new Set(items.map((i) => i.path).filter((p): p is string => !!p))]
  let done = 0
  const files = new Map<string, Uint8Array | Error>()
  await mapLimit(unique, PARALLEL, async (path) => {
    try {
      files.set(path, await load(path))
    } catch (e) {
      files.set(path, e instanceof Error ? e : new Error("no se ha podido descargar"))
    }
    onProgress(`${label} ${++done}/${unique.length}…`)
  })

  // Archivos idénticos subidos por separado (la misma factura en dos fichas):
  // se tratan como uno solo, para que no salgan repetidos ni se cuenten dos veces.
  const firstByHash = new Map<string, string>()
  const canonical = new Map<string, string>()
  for (const path of unique) {
    const file = files.get(path)
    if (!file || file instanceof Error) continue
    const digest = await crypto.subtle.digest("SHA-256", file as BufferSource)
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
    const first = firstByHash.get(hash)
    if (first) canonical.set(path, first)
    else firstByHash.set(hash, path)
  }

  // 2. Une en orden y apunta dónde empieza cada uno.
  let pages = 0
  for (const item of items) {
    if (!item.path) {
      rows.push({ title: item.title, amount: item.amount, note: item.missing ?? "sin archivo" })
      problems.push(`${item.title}: ${item.missing ?? "sin archivo"}`)
      continue
    }
    const path = canonical.get(item.path) ?? item.path
    const seen = startByPath.get(path)
    if (seen !== undefined) {
      rows.push({ title: item.title, amount: item.amount, page: seen, note: "misma factura" })
      continue
    }
    const file = files.get(path)
    if (!file || file instanceof Error) {
      const why = file instanceof Error ? file.message : "no se ha podido descargar"
      rows.push({ title: item.title, amount: item.amount, note: "no incluida" })
      problems.push(`${item.title}: ${why}`)
      continue
    }
    try {
      const added = await append(body, file)
      startByPath.set(path, pages + 1)
      rows.push({ title: item.title, amount: item.amount, page: pages + 1 })
      pages += added
    } catch {
      rows.push({ title: item.title, amount: item.amount, note: "no incluida" })
      problems.push(`${item.title}: el archivo está dañado, protegido o en un formato que no se puede unir`)
    }
  }

  // 3. Índice al principio. Los números de página cuentan las páginas del índice.
  const out = await PDFDocument.create()
  const font = await out.embedFont(StandardFonts.Helvetica)
  const bold = await out.embedFont(StandardFonts.HelveticaBold)
  const PER_PAGE = 42
  const indexPages = Math.max(1, Math.ceil(rows.length / PER_PAGE))
  const grey = rgb(0.4, 0.4, 0.4)
  let page: PDFPage | null = null
  let y = 0
  rows.forEach((row, i) => {
    if (i % PER_PAGE === 0) {
      page = out.addPage(A4)
      y = 790
      page.drawText(safe(heading), { x: 50, y, size: 16, font: bold })
      y -= 18
      page.drawText(safe(`Generado el ${new Date().toLocaleString("es-ES")} · ${items.length} documentos`), { x: 50, y, size: 9, font, color: grey })
      y -= 26
      page.drawText("Documento", { x: 50, y, size: 9, font: bold, color: grey })
      page.drawText("Importe", { x: 420, y, size: 9, font: bold, color: grey })
      page.drawText("Página", { x: 500, y, size: 9, font: bold, color: grey })
      y -= 16
    }
    const p = page as unknown as PDFPage
    p.drawText(fit(row.title, font, 9.5, 360), { x: 50, y, size: 9.5, font })
    if (row.amount) p.drawText(safe(row.amount), { x: 420, y, size: 9.5, font })
    const where = row.page ? String(row.page + indexPages) + (row.note ? ` (${row.note})` : "") : (row.note ?? "")
    p.drawText(fit(where, row.page ? font : bold, 9.5, 90), { x: 500, y, size: 9.5, font: row.page ? font : bold, color: row.page ? rgb(0, 0, 0) : rgb(0.75, 0, 0) })
    y -= 16
  })
  if (!rows.length) {
    page = out.addPage(A4)
    page.drawText(safe(heading), { x: 50, y: 790, size: 16, font: bold })
    page.drawText("No hay documentos en este trimestre.", { x: 50, y: 760, size: 10, font })
  }
  const copied = await out.copyPages(body, body.getPageIndices())
  copied.forEach((p) => out.addPage(p))
  out.setTitle(heading)
  // Página (del PDF final, contando el índice) donde empieza cada archivo, por su ruta.
  const pageByPath = new Map<string, number>()
  for (const item of items) {
    if (!item.path) continue
    const start = startByPath.get(canonical.get(item.path) ?? item.path)
    if (start !== undefined) pageByPath.set(item.path, start + indexPages)
  }
  return { bytes: await out.save(), problems, included: startByPath.size, pageByPath }
}

