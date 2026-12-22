"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ExternalLink, Link2, Search, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { fetchProductList } from "@/lib/api"
import { invoicePath, invoiceViewUrl } from "@/lib/invoices"
import { notify } from "@/components/feedback"

/* eslint-disable @typescript-eslint/no-explicit-any -- los productos llegan sin tipar desde la API */

export interface LinkedInvoice {
  path: string
  label: string
}

const dateEs = (iso?: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—")

/**
 * Elegir una factura ya subida en otro producto (por ejemplo, el mismo pedido
 * con dos artículos) para usar ese mismo archivo, sin volver a subirlo.
 * Salen primero las del mismo proveedor y fecha que el producto que se edita.
 */
export function LinkInvoiceDialog({
  productId,
  supplier,
  purchaseDate,
  onPick,
  onClose,
}: {
  productId?: string
  supplier?: string
  purchaseDate?: string
  onPick: (invoice: LinkedInvoice) => void
  onClose: () => void
}) {
  const [products, setProducts] = useState<any[] | null>(null)
  const [query, setQuery] = useState("")
  // onClose puede cambiar en cada render del padre: se guarda para no recargar la lista.
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    fetchProductList()
      .then((data) => setProducts(data as any[]))
      .catch(() => {
        notify("No se ha podido cargar la lista de productos.", "error")
        closeRef.current()
      })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Una fila por archivo de factura, con todos los productos que ya la usan.
  const options = useMemo(() => {
    const byPath = new Map<string, any[]>()
    for (const p of products ?? []) {
      if (p.id === productId) continue
      const path = invoicePath(p.facturaUrl)
      if (!path) continue
      byPath.set(path, [...(byPath.get(path) ?? []), p])
    }
    const norm = (s?: string | null) => (s ?? "").trim().toLowerCase()
    const day = (purchaseDate ?? "").slice(0, 10)
    const score = (items: any[]) => {
      const first = items[0]
      const sameSupplier = !!supplier && norm(first.supplier) === norm(supplier)
      const sameDay = !!day && (first.purchaseDate ?? "").slice(0, 10) === day
      return (sameSupplier ? 2 : 0) + (sameDay ? 1 : 0)
    }
    const q = norm(query)
    return [...byPath.entries()]
      .map(([path, items]) => ({ path, items, score: score(items) }))
      .filter(({ items }) =>
        !q ||
        items.some((p) => [p.name, p.supplier, p.size, p.sku, dateEs(p.purchaseDate)].some((v) => norm(v).includes(q))),
      )
      .sort((a, b) => b.score - a.score || (b.items[0].purchaseDate ?? "").localeCompare(a.items[0].purchaseDate ?? ""))
  }, [products, productId, supplier, purchaseDate, query])

  const view = async (path: string) => {
    try {
      window.open(await invoiceViewUrl(path), "_blank", "noopener,noreferrer")
    } catch (e) {
      notify(e instanceof Error ? e.message : "No se ha podido abrir la factura.", "error")
    }
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-3 backdrop-blur-xs sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-[22px] border border-[var(--rim)] bg-popover shadow-[var(--shadow-pop)]">
        <header className="flex items-center gap-3 border-b border-border px-5 py-4">
          <Link2 className="size-4 text-primary" />
          <h2 className="text-base font-bold">Vincular una factura ya subida</h2>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="ml-auto grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
            <X className="size-4" />
          </button>
        </header>
        <div className="border-b border-border px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por producto, proveedor, talla o fecha" className="pl-9" />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Solo salen productos con factura subida. Arriba, los del mismo proveedor y fecha.</p>
        </div>
        <div className="flex-1 overflow-y-auto">
          {!products && <p className="px-5 py-6 text-sm text-muted-foreground">Cargando…</p>}
          {products && options.length === 0 && <p className="px-5 py-6 text-sm text-muted-foreground">No hay facturas que coincidan.</p>}
          {options.map(({ path, items, score }) => {
            const first = items[0]
            return (
              <div key={path} className="flex items-center gap-2 border-b border-border px-5 py-3 last:border-0">
                <button
                  type="button"
                  onClick={() => onPick({ path, label: `${first.name}${first.size ? ` (${first.size})` : ""} · ${first.supplier || "sin proveedor"} · ${dateEs(first.purchaseDate)}` })}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block truncate text-sm font-medium hover:text-primary">
                    {items.map((p) => `${p.name}${p.size ? ` (${p.size})` : ""}`).join(" · ")}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {first.supplier || "Sin proveedor"} · {dateEs(first.purchaseDate)}
                    {items.length > 1 ? ` · ya la usan ${items.length} productos` : ""}
                    {score === 3 ? " · mismo pedido probable" : ""}
                  </span>
                </button>
                <button type="button" onClick={() => void view(path)} title="Ver factura" aria-label="Ver factura" className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground">
                  <ExternalLink className="size-4" />
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
