import { apiFetch, describeApiError } from "@/lib/api"
import { supabase } from "@/lib/supabase"
import { invoicePath } from "@/lib/invoices"
import { purchaseInvoiceStatus } from "@/lib/fiscal"
import { buildQuarterlyCsvs, quarterlyData, saveFile } from "@/lib/quarterly-export"
import { createZip } from "@/lib/zip"
import type { SaleInvoice } from "@/lib/sale-invoices"
import { buildMergedPdf, dateEs, money, type Item, type Progress } from "@/lib/pdf-merge"

/* eslint-disable @typescript-eslint/no-explicit-any -- los productos llegan sin tipar desde la API */

/*
 * «Exportar para el gestor»: un ZIP con los CSV del trimestre y dos PDF,
 * uno con todas las facturas de compra y otro con las de venta, cada uno con
 * un índice al principio. Todo se hace en el navegador.
 */

const BUCKET = "invoices"

async function downloadFile(path: string): Promise<Uint8Array> {
  const { data, error } = await supabase.storage.from(BUCKET).download(path)
  if (error || !data) throw new Error(error?.message || "no se ha podido descargar")
  return new Uint8Array(await data.arrayBuffer())
}

async function fetchSaleInvoices(): Promise<SaleInvoice[]> {
  const res = await apiFetch("/invoices")
  if (!res.ok) throw new Error(describeApiError(res.status))
  return (await res.json()) as SaleInvoice[]
}

/** Exporta el ZIP del trimestre: CSV + PDF de compras + PDF de ventas + LEEME. */
export async function downloadGestorZip(products: any[], year: number, quarter: number, onProgress: Progress) {
  const tag = `${year}-T${quarter}`
  const { sales, purchases, returns } = quarterlyData(products, year, quarter)

  // Compras del trimestre, por fecha de compra.
  const purchaseItems: Item[] = purchases.map((p: any) => {
    const status = purchaseInvoiceStatus(p)
    const title = [dateEs(p.purchaseDate), p.supplier || "Proveedor sin indicar", p.name, p.size ? `talla ${p.size}` : ""].filter(Boolean).join(" · ")
    const note = p.invoiceRequestNote ? ` (${p.invoiceRequestNote})` : ""
    const missing =
      status === "missing-proof"
        ? "falta justificante"
        : status === "requested"
          ? `factura pedida${note}`
          : status === "unavailable"
            ? `el vendedor no la emite${note}`
            : status === "before-start"
              ? "anterior al alta"
              : "falta factura"
    return { title, amount: p.purchasePrice != null ? money(Number(p.purchasePrice) + Number(p.additionalPrice || 0)) : undefined, path: invoicePath(p.facturaUrl), missing }
  })

  // Ventas: facturas con fecha de operación en el trimestre.
  onProgress("Buscando las facturas de venta…")
  const invoices = (await fetchSaleInvoices())
    .filter((inv) => {
      const [y, m] = inv.operationDate.slice(0, 7).split("-").map(Number)
      return y === year && Math.ceil(m / 3) === quarter
    })
    .sort((a, b) => a.operationDate.localeCompare(b.operationDate) || a.series.localeCompare(b.series) || a.number - b.number)
  const saleItems: Item[] = invoices.map((inv) => ({
    title: `${inv.fullNumber} · ${dateEs(inv.operationDate)} · ${inv.description}`,
    amount: money(inv.total),
    path: inv.pdfPath,
    missing: "sin PDF guardado",
  }))

  const buyPdf = await buildMergedPdf(`Facturas de compra · ${quarter}T ${year}`, purchaseItems, downloadFile, onProgress, "Uniendo facturas de compra")
  const sellPdf = await buildMergedPdf(`Facturas de venta · ${quarter}T ${year}`, saleItems, downloadFile, onProgress, "Uniendo facturas de venta")

  // Los CSV se hacen después de los PDF: así cada venta lleva la página donde está su factura.
  onProgress("Generando los CSV…")
  const salesPdfName = `${tag}-facturas-ventas.pdf`
  const pageByNumber = new Map<string, number>()
  for (const inv of invoices) {
    const page = inv.pdfPath ? sellPdf.pageByPath.get(inv.pdfPath) : undefined
    if (page) pageByNumber.set(inv.fullNumber, page)
  }
  const csv = buildQuarterlyCsvs(products, year, quarter, { pdfName: salesPdfName, pageByNumber })

  // Ventas del trimestre que aún no tienen ninguna factura.
  // Las de efectivo no se listan: su factura se hace fuera de la app.
  const salesWithoutInvoice = sales.filter(
    (p: any) => !(p.saleInvoices?.length > 0) && !p.linkedInvoice && String(p.sellPlatform || "").toLowerCase() !== "efectivo",
  )

  onProgress("Creando el ZIP…")
  const lines = [
    `Exportación para el gestor · ${quarter}T ${year}`,
    `Generada el ${new Date().toLocaleString("es-ES")}`,
    "",
    `- ${tag}-resumen.csv, ${tag}-ventas.csv (${csv.stats.sales}) y ${tag}-compras.csv (${csv.stats.purchases}). En ventas, la columna «Referencia factura» dice en qué página de ${salesPdfName} está la factura de cada venta.`,
    ...(csv.stats.cashSales ? [`- ${tag}-ventas-efectivo.csv: ventas en efectivo (${csv.stats.cashSales}), aparte; sus facturas se hacen fuera de la app.`] : []),
    "  Los CSV usan «;» como separador y coma decimal: se abren directamente con Excel.",
    `- ${tag}-facturas-compras.pdf: ${buyPdf.included} archivos de ${purchaseItems.length} compras.`,
    `- ${tag}-facturas-ventas.pdf: ${sellPdf.included} facturas de venta con fecha de operación en el trimestre.`,
    "",
    "Pendiente o con problemas:",
    ...(buyPdf.problems.length ? ["", "Compras:", ...buyPdf.problems.map((p) => `  · ${p}`)] : []),
    ...(sellPdf.problems.length ? ["", "Facturas de venta:", ...sellPdf.problems.map((p) => `  · ${p}`)] : []),
    ...(salesWithoutInvoice.length
      ? ["", "Ventas del trimestre sin factura emitida:", ...salesWithoutInvoice.map((p: any) => `  · ${dateEs(p.sellDate)} · ${p.name}${p.size ? ` · talla ${p.size}` : ""}`)]
      : []),
    ...(!buyPdf.problems.length && !sellPdf.problems.length && !salesWithoutInvoice.length ? ["  Nada: está todo."] : []),
    ...(returns.length
      ? [
          "",
          "Compras en devolución (no incluidas en los CSV ni en el PDF de compras; pendientes de reembolso):",
          ...returns.map(
            (p: any) =>
              `  · ${dateEs(p.purchaseDate)} · ${p.supplier || "Proveedor sin indicar"} · ${p.name}${p.size ? ` · talla ${p.size}` : ""} · ${money(Number(p.purchasePrice || 0) + Number(p.additionalPrice || 0))}`,
          ),
        ]
      : []),
    "",
  ]
  const enc = new TextEncoder()
  const zip = createZip([
    ...csv.files,
    { name: `${tag}-facturas-compras.pdf`, data: buyPdf.bytes },
    { name: `${tag}-facturas-ventas.pdf`, data: sellPdf.bytes },
    // BOM para que el Bloc de notas de Windows muestre bien las tildes.
    { name: "LEEME.txt", data: enc.encode("\uFEFF" + lines.join("\r\n")) },
  ])
  saveFile(zip, `${tag}-gestor.zip`, "application/zip")
  return {
    purchases: buyPdf.included,
    sales: sellPdf.included,
    problems: buyPdf.problems.length + sellPdf.problems.length + salesWithoutInvoice.length,
  }
}
