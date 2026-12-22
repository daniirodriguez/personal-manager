"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Link2, Search, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { notify } from "@/components/feedback"
import { fetchSaleInvoices, type SaleInvoiceWithLinks } from "@/lib/sale-invoices"

const dateEs = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—")
const money = (n: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(n)

const REGIME_LABELS: Record<string, string> = {
  REBU: "REBU",
  GENERAL_21: "General 21 %",
  GENERAL_10: "General 10 %",
  INTRACOMUNITARIA: "Intracomunitaria",
  EXPORTACION: "Exportación",
  NO_SUJETA: "No sujeta",
}

/**
 * Elegir una factura de venta ya emitida o registrada para incluir en ella
 * otro artículo de la misma venta (varios artículos, una sola factura).
 * Salen primero las de la misma fecha y plataforma que la venta.
 */
export function LinkSaleInvoiceDialog({
  sellDate,
  sellPlatform,
  onPick,
  onClose,
}: {
  sellDate?: string | null
  sellPlatform?: string | null
  onPick: (invoice: SaleInvoiceWithLinks) => void
  onClose: () => void
}) {
  const [invoices, setInvoices] = useState<SaleInvoiceWithLinks[] | null>(null)
  const [query, setQuery] = useState("")
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    fetchSaleInvoices()
      .then(setInvoices)
      .catch((e: unknown) => {
        notify(`No se han podido cargar las facturas.\n${e instanceof Error ? e.message : ""}`, "error")
        closeRef.current()
      })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const options = useMemo(() => {
    const day = (sellDate ?? "").slice(0, 10)
    const platform = (sellPlatform ?? "").trim().toLowerCase()
    const q = query.trim().toLowerCase()
    const score = (i: SaleInvoiceWithLinks) =>
      (day && i.operationDate.slice(0, 10) === day ? 2 : 0) + (platform && (i.platform ?? "").trim().toLowerCase() === platform ? 1 : 0)
    return (invoices ?? [])
      .filter(
        (i) =>
          !q ||
          [i.fullNumber, i.description, i.buyerName, i.platform, dateEs(i.operationDate), ...i.linkedProducts.map((p) => p.name)].some((v) =>
            (v ?? "").toLowerCase().includes(q),
          ),
      )
      .map((i) => ({ invoice: i, score: score(i) }))
      .sort((a, b) => b.score - a.score || b.invoice.operationDate.localeCompare(a.invoice.operationDate))
  }, [invoices, query, sellDate, sellPlatform])

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-3 backdrop-blur-xs sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-[22px] border border-[var(--rim)] bg-popover shadow-[var(--shadow-pop)]">
        <header className="flex items-center gap-3 border-b border-border px-5 py-4">
          <Link2 className="size-4 text-primary" />
          <h2 className="text-base font-bold">Incluir en una factura de venta</h2>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="ml-auto grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
            <X className="size-4" />
          </button>
        </header>
        <div className="border-b border-border px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por número, artículo, comprador o fecha" className="pl-9" />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Para varios artículos vendidos juntos con una sola factura. El artículo tomará el régimen de la factura. Arriba, las de la misma fecha y plataforma.
          </p>
        </div>
        <div className="flex-1 overflow-y-auto">
          {!invoices && <p className="px-5 py-6 text-sm text-muted-foreground">Cargando…</p>}
          {invoices && options.length === 0 && <p className="px-5 py-6 text-sm text-muted-foreground">No hay facturas que coincidan.</p>}
          {options.map(({ invoice: i, score }) => (
            <button
              key={i.id}
              type="button"
              onClick={() => onPick(i)}
              className="flex w-full items-center gap-3 border-b border-border px-5 py-3 text-left last:border-0 hover:bg-accent/50"
            >
              <span className="w-20 shrink-0 font-mono text-sm font-semibold">{i.fullNumber}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">
                  {i.description}
                  {i.linkedProducts.length ? ` + ${i.linkedProducts.map((p) => p.name).join(", ")}` : ""}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {dateEs(i.operationDate)} · {REGIME_LABELS[i.fiscalRegime] ?? i.fiscalRegime}
                  {i.buyerName ? ` · ${i.buyerName}` : i.platform ? ` · ${i.platform}` : ""}
                  {score >= 2 ? " · misma fecha" : ""}
                </span>
              </span>
              <span className="shrink-0 text-sm tabular-nums">{money(i.total)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
