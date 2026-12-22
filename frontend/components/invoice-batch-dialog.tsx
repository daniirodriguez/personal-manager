"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { BUSINESS_START_DATE, SALE_STATUSES, madridDateString, quarterRange, saleAccrualDate } from "@/lib/fiscal"
import {
  downloadInvoicesPdf,
  issueInvoiceBatch,
  storeInvoicePdf,
  type Buyer,
  type InvoiceType,
  type SaleInvoice,
} from "@/lib/sale-invoices"
import { notify, confirmAction } from "@/components/feedback"
import { BuyerFields, EMPTY_BUYER, buyerIncomplete } from "@/components/buyer-fields"

/* eslint-disable @typescript-eslint/no-explicit-any -- los productos llegan sin tipar desde la API */

const REGIME_LABELS: Record<string, string> = {
  REBU: "REBU",
  GENERAL_21: "General 21 %",
  GENERAL_10: "General 10 %",
  EXPORTACION: "Exportación",
  INTRACOMUNITARIA: "Intracomunitaria",
  NO_SUJETA: "No sujeta",
}
const BATCH_REGIMES = ["REBU", "GENERAL_21", "GENERAL_10", "EXPORTACION", "NO_SUJETA", "INTRACOMUNITARIA"]

const money = (n: number) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(n)
const dateEs = (iso: string) => madridDateString(iso).split("-").reverse().join("/")

type Row = { product: any; selected: boolean; regime: string; type: InvoiceType; buyer: Buyer }

// Una entrega intracomunitaria solo puede ir en factura completa.
const needsComplete = (regime: string) => regime === "INTRACOMUNITARIA"

/** Primer y último número de una serie, como «FS-0001 a FS-0012». */
function range(invoices: SaleInvoice[], series: string) {
  const list = invoices.filter((i) => i.fullNumber.startsWith(series + "-"))
  if (!list.length) return null
  const first = list[0].fullNumber, last = list[list.length - 1].fullNumber
  return list.length === 1 ? first : `${first} a ${last}`
}

/** Ventas del trimestre sin factura, listas para emitir (FS o FG). */
export function pendingInvoiceSales(products: any[], year: number, quarter: number) {
  const { start, end } = quarterRange(year, quarter)
  return products
    .filter((p) => {
      if (!SALE_STATUSES.includes(p.status) || !(Number(p.sellPrice) > 0) || !p.sellDate) return false
      if (p.saleInvoices?.length || p.linkedInvoice) return false // ya facturada (propia o incluida en otra)
      if (p.fiscalRegime === "NO_APTO") return false // venta personal: sin factura
      if (String(p.sellPlatform || "").toLowerCase() === "efectivo") return false // en efectivo, la factura se hace fuera de la app
      // Devengo pendiente (entradas sin entregar ni cobrar): aún no toca facturar.
      const accrual = saleAccrualDate(p)
      if (!accrual) return false
      const date = new Date(accrual)
      return date >= BUSINESS_START_DATE && date >= start && date < end
    })
    .sort((a, b) => +new Date(saleAccrualDate(a)!) - +new Date(saleAccrualDate(b)!))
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
      return {
        product,
        regime,
        type: needsComplete(regime) ? "COMPLETA" : "SIMPLIFICADA",
        buyer: EMPTY_BUYER,
        selected: Boolean(regime),
      }
    }),
  )
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState("")
  const [issued, setIssued] = useState<SaleInvoice[] | null>(null)
  const [pdfErrors, setPdfErrors] = useState<string[]>([])
  // null: lista de ventas. Un número: datos del comprador de la FG que toca.
  const [step, setStep] = useState<number | null>(null)

  const selected = rows.filter((r) => r.selected)
  const fgRows = selected.filter((r) => r.type === "COMPLETA")
  const fsCount = selected.length - fgRows.length
  const total = selected.reduce((s, r) => s + Number(r.product.sellPrice), 0)
  const update = (id: string, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.product.id === id ? { ...r, ...patch } : r)))
  const allSelectable = rows.filter((r) => r.regime)

  const issueAll = async () => {
    if (!selected.length) return
    const parts = [
      fsCount && `${fsCount} simplificada${fsCount > 1 ? "s" : ""} (serie FS)`,
      fgRows.length && `${fgRows.length} completa${fgRows.length > 1 ? "s" : ""} (serie FG)`,
    ].filter(Boolean)
    if (
      !(await confirmAction({
        title: "Emitir facturas",
        message: `Se emitirán ${parts.join(" y ")} por un total de ${money(total)}, numeradas por fecha de la operación y con fecha de expedición de hoy.\n\nMientras tengan factura, esas ventas no se podrán deshacer ni cambiar de precio, fecha o régimen.`,
        confirmLabel: `Emitir ${selected.length}`,
      }))
    )
      return
    setBusy(true)
    let invoices: SaleInvoice[]
    try {
      setProgress("Emitiendo…")
      invoices = await issueInvoiceBatch(
        selected.map((r) => ({
          productId: r.product.id,
          fiscalRegime: r.regime,
          type: r.type,
          ...(r.type === "COMPLETA" && { buyer: r.buyer }),
        })),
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
    setStep(null)
    setBusy(false)
    setProgress("")
  }

  // Emitir: si hay completas, primero se piden los datos de cada comprador.
  const start = () => {
    if (fgRows.length) setStep(0)
    else void issueAll()
  }
  const current = step !== null ? fgRows[step] : null
  const next = () => {
    if (!current || step === null) return
    if (buyerIncomplete(current.buyer)) return notify("Rellena nombre, NIF, país y domicilio del comprador.", "error")
    if (step < fgRows.length - 1) setStep(step + 1)
    else void issueAll()
  }

  const finish = () => {
    if (issued) onDone()
    else onClose()
  }

  const fsRange = issued && range(issued, "FS")
  const fgRange = issued && range(issued, "FG")

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-card border border-border shadow-2xl text-card-foreground">
        <div className="p-6 pb-3 space-y-1">
          <h2 className="text-lg font-semibold tracking-tight">
            {current ? `Factura completa ${step! + 1} de ${fgRows.length}` : `Facturas del ${quarter}.º trimestre de ${year}`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {issued
              ? `Emitidas ${issued.length} facturas: ${[fsRange, fgRange].filter(Boolean).join(" y ")}.`
              : current
                ? "Datos del comprador. Se imprimen en la factura completa (FG)."
                : "Ventas sin factura. Elige simplificada (FS) para particulares y marketplaces, o completa (FG) para empresas y autónomos. Desmarca las que no quieras emitir ahora."}
          </p>
        </div>

        {issued ? (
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
        ) : current ? (
          <>
            <div className="px-6 overflow-y-auto flex-1 space-y-4">
              <div className="rounded-lg border border-border/60 p-3 text-sm">
                <p className="font-medium">{current.product.name}</p>
                <p className="text-xs text-muted-foreground">
                  {dateEs(current.product.accrualDate ?? current.product.sellDate)} · {current.product.sellPlatform || "Venta directa"} ·{" "}
                  {REGIME_LABELS[current.regime] ?? current.regime} · {money(Number(current.product.sellPrice))}
                </p>
              </div>
              <BuyerFields
                key={current.product.id}
                buyer={current.buyer}
                onChange={(buyer) => update(current.product.id, { buyer })}
                intracommunity={needsComplete(current.regime)}
                autoFocus
              />
              {step! > 0 && (
                <button
                  type="button"
                  className="text-xs font-medium text-primary hover:underline"
                  onClick={() => update(current.product.id, { buyer: fgRows[step! - 1].buyer })}
                >
                  Usar el mismo comprador que la anterior
                </button>
              )}
            </div>
            <div className="p-6 pt-4 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-border/50">
              <p className="text-sm text-muted-foreground">{progress || `${fsCount} FS · ${fgRows.length} FG · ${money(total)}`}</p>
              <div className="flex gap-3">
                <Button variant="outline" onClick={() => setStep(step! > 0 ? step! - 1 : null)} disabled={busy}>
                  Atrás
                </Button>
                <Button onClick={next} disabled={busy}>
                  {step! < fgRows.length - 1 ? "Siguiente" : `Emitir ${selected.length} facturas`}
                </Button>
              </div>
            </div>
          </>
        ) : (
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
                      <th className="py-2 pr-2 text-left">Factura</th>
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
                            disabled={busy || !r.regime}
                            onChange={(e) => update(r.product.id, { selected: e.target.checked })}
                          />
                        </td>
                        <td className="py-2 pr-2 whitespace-nowrap">{dateEs(r.product.accrualDate ?? r.product.sellDate)}</td>
                        <td className="py-2 pr-2">{r.product.name}</td>
                        <td className="py-2 pr-2">{r.product.sellPlatform || "—"}</td>
                        <td className="py-2 pr-2">
                          {r.product.fiscalRegime ? (
                            REGIME_LABELS[r.product.fiscalRegime]
                          ) : (
                            <select
                              value={r.regime}
                              disabled={busy}
                              onChange={(e) =>
                                update(r.product.id, {
                                  regime: e.target.value,
                                  selected: Boolean(e.target.value),
                                  ...(needsComplete(e.target.value) && { type: "COMPLETA" as const }),
                                })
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
                        <td className="py-2 pr-2">
                          <select
                            value={r.type}
                            disabled={busy || needsComplete(r.regime)}
                            title={needsComplete(r.regime) ? "Una intracomunitaria siempre va en factura completa" : undefined}
                            onChange={(e) => update(r.product.id, { type: e.target.value as InvoiceType })}
                            className="rounded-md border border-input bg-background px-2 py-1 text-xs"
                          >
                            <option value="SIMPLIFICADA">FS</option>
                            <option value="COMPLETA">FG</option>
                          </select>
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
                {progress || `${selected.length} seleccionadas (${fsCount} FS · ${fgRows.length} FG) · ${money(total)}`}
              </p>
              <div className="flex gap-3">
                <Button variant="outline" onClick={onClose} disabled={busy}>
                  Cancelar
                </Button>
                <Button onClick={start} disabled={busy || selected.length === 0}>
                  {fgRows.length ? "Siguiente: datos de las FG" : `Emitir ${selected.length || ""} facturas`}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
