"use client"

import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { BUSINESS_START_DATE, SALE_STATUSES, madridDateString, quarterRange } from "@/lib/fiscal"
import {
  downloadInvoicesPdf,
  issueInvoiceBatch,
  storeInvoicePdf,
  type SaleInvoice,
} from "@/lib/sale-invoices"
import { notify, confirmAction } from "@/components/feedback"

/* eslint-disable @typescript-eslint/no-explicit-any -- los productos llegan sin tipar desde la API */

const REGIME_LABELS: Record<string, string> = {
  REBU: "REBU",
  GENERAL_21: "General 21 %",
  GENERAL_10: "General 10 %",
  EXPORTACION: "Exportación",
  INTRACOMUNITARIA: "Intracomunitaria",
  NO_SUJETA: "No sujeta",
}
// En lote solo se emiten simplificadas: la intracomunitaria necesita completa.
const BATCH_REGIMES = ["REBU", "GENERAL_21", "GENERAL_10", "EXPORTACION", "NO_SUJETA"]

const money = (n: number) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(n)
const dateEs = (iso: string) => madridDateString(iso).split("-").reverse().join("/")

type Row = { product: any; selected: boolean; regime: string; blocked?: string }

/** Ventas del trimestre sin factura, listas para emitir como simplificadas. */
export function pendingInvoiceSales(products: any[], year: number, quarter: number) {
  const { start, end } = quarterRange(year, quarter)
  return products
    .filter((p) => {
      if (!SALE_STATUSES.includes(p.status) || !(Number(p.sellPrice) > 0) || !p.sellDate) return false
      if (p.saleInvoices?.length) return false
      const date = new Date(p.accrualDate ?? p.sellDate)
      return date >= BUSINESS_START_DATE && date >= start && date < end
    })
    .sort((a, b) => +new Date(a.accrualDate ?? a.sellDate) - +new Date(b.accrualDate ?? b.sellDate))
}

export function InvoiceBatchDialog({
  products,
  year,
  quarter,
  onClose,
  onDone,
}: {
  products: any[]
  year: number
  quarter: number
  onClose: () => void
  onDone: () => void
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    pendingInvoiceSales(products, year, quarter).map((product) => {
      const regime = product.fiscalRegime || ""
      const blocked =
        regime === "INTRACOMUNITARIA"
          ? "Intracomunitaria: emítela desde la ficha como factura completa."
          : undefined
      return { product, regime, blocked, selected: !blocked && Boolean(regime) }
    }),
  )
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState("")
  const [issued, setIssued] = useState<SaleInvoice[] | null>(null)
  const [pdfErrors, setPdfErrors] = useState<string[]>([])

  const selected = rows.filter((r) => r.selected)
  const total = useMemo(() => selected.reduce((s, r) => s + Number(r.product.sellPrice), 0), [selected])
  const update = (id: string, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.product.id === id ? { ...r, ...patch } : r)))
  const allSelectable = rows.filter((r) => !r.blocked && r.regime)

  const submit = async () => {
    if (!selected.length) return
    if (
      !(await confirmAction({
        title: "Emitir facturas",
        message: `Se emitirán ${selected.length} facturas simplificadas (serie FS) por un total de ${money(total)}, numeradas por fecha de venta y con fecha de expedición de hoy.\n\nMientras tengan factura, esas ventas no se podrán deshacer ni cambiar de precio, fecha o régimen.`,
        confirmLabel: `Emitir ${selected.length}`,
      }))
    )
      return
    setBusy(true)
    let invoices: SaleInvoice[]
    try {
      setProgress("Emitiendo…")
      invoices = await issueInvoiceBatch(
        selected.map((r) => ({ productId: r.product.id, fiscalRegime: r.regime })),
      )
    } catch (err) {
      setBusy(false)
      setProgress("")
      notify(`No se ha emitido ninguna factura.\n${err instanceof Error ? err.message : ""}`, "error")
      return
    }
    const stored: SaleInvoice[] = []
    const errors: string[] = []
    for (const [i, invoice] of invoices.entries()) {
      setProgress(`Guardando PDF ${i + 1} de ${invoices.length}…`)
      try {
        stored.push(await storeInvoicePdf(invoice))
      } catch {
        stored.push(invoice)
        errors.push(invoice.fullNumber)
      }
    }
    setIssued(stored)
    setPdfErrors(errors)
    setBusy(false)
    setProgress("")
  }

  const finish = () => {
    if (issued) onDone()
    else onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-card border border-border shadow-2xl text-card-foreground">
        <div className="p-6 pb-3 space-y-1">
          <h2 className="text-lg font-semibold tracking-tight">
            Facturas simplificadas · {quarter}.º trimestre de {year}
          </h2>
          <p className="text-sm text-muted-foreground">
            {issued
              ? `Emitidas ${issued.length} facturas: ${issued[0]?.fullNumber} a ${issued[issued.length - 1]?.fullNumber}.`
              : "Ventas sin factura. Desmarca las que no quieras emitir ahora. Las ventas a empresas emítelas desde su ficha como factura completa."}
          </p>
        </div>

        {!issued ? (
          <>
            <div className="px-6 overflow-y-auto flex-1">
              {rows.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No hay ventas sin factura en este trimestre.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b border-border/60">
                      <th className="py-2 pr-2 text-left">
                        <input
                          type="checkbox"
                          aria-label="Seleccionar todas"
                          checked={allSelectable.length > 0 && allSelectable.every((r) => r.selected)}
                          onChange={(e) => allSelectable.forEach((r) => update(r.product.id, { selected: e.target.checked }))}
                          disabled={busy}
                        />
                      </th>
                      <th className="py-2 pr-2 text-left">Fecha</th>
                      <th className="py-2 pr-2 text-left">Producto</th>
                      <th className="py-2 pr-2 text-left">Plataforma</th>
                      <th className="py-2 pr-2 text-left">Régimen</th>
                      <th className="py-2 text-right">Importe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.product.id} className="border-b border-border/30 align-top">
                        <td className="py-2 pr-2">
                          <input
                            type="checkbox"
                            checked={r.selected}
                            disabled={busy || Boolean(r.blocked) || !r.regime}
                            onChange={(e) => update(r.product.id, { selected: e.target.checked })}
                          />
                        </td>
                        <td className="py-2 pr-2 whitespace-nowrap">{dateEs(r.product.accrualDate ?? r.product.sellDate)}</td>
                        <td className="py-2 pr-2">
                          {r.product.name}
                          {r.blocked && <p className="text-xs text-amber-500">{r.blocked}</p>}
                        </td>
                        <td className="py-2 pr-2">{r.product.sellPlatform || "—"}</td>
                        <td className="py-2 pr-2">
                          {r.product.fiscalRegime ? (
                            REGIME_LABELS[r.product.fiscalRegime]
                          ) : (
                            <select
                              value={r.regime}
                              disabled={busy}
                              onChange={(e) =>
                                update(r.product.id, { regime: e.target.value, selected: Boolean(e.target.value) })
                              }
                              className="rounded-md border border-input bg-background px-2 py-1 text-xs"
                            >
                              <option value="">Elegir régimen</option>
                              {BATCH_REGIMES.map((value) => (
                                <option key={value} value={value}>
                                  {REGIME_LABELS[value]}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="py-2 text-right tabular-nums">{money(Number(r.product.sellPrice))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="p-6 pt-4 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-border/50">
              <p className="text-sm text-muted-foreground">
                {progress || `${selected.length} seleccionadas · ${money(total)}`}
              </p>
              <div className="flex gap-3">
                <Button variant="outline" onClick={onClose} disabled={busy}>
                  Cancelar
                </Button>
                <Button onClick={submit} disabled={busy || selected.length === 0}>
                  Emitir {selected.length || ""} facturas
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="p-6 pt-2 space-y-4">
            {pdfErrors.length > 0 && (
              <p className="text-sm text-amber-500">
                No se ha podido guardar el PDF de {pdfErrors.join(", ")}. Están emitidas; el PDF se generará al pulsar
                «Ver factura» en su ficha.
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <Button
                variant="outline"
                onClick={() =>
                  downloadInvoicesPdf(issued, `facturas-${year}-T${quarter}-${issued[0]?.fullNumber}-a-${issued[issued.length - 1]?.fullNumber}.pdf`)
                }
              >
                Descargar todas en un PDF
              </Button>
              <Button onClick={finish}>Cerrar</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
