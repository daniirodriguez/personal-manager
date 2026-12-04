"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  issueInvoice,
  storeInvoicePdf,
  type InvoiceType,
  type SaleInvoice,
} from "@/lib/sale-invoices"
import { notify, confirmAction } from "@/components/feedback"

/* eslint-disable @typescript-eslint/no-explicit-any -- los productos llegan sin tipar desde la API */

const REGIMES = [
  ["REBU", "REBU"],
  ["GENERAL_21", "Régimen general — 21 %"],
  ["GENERAL_10", "Régimen general — 10 %"],
  ["INTRACOMUNITARIA", "Intracomunitaria (solo factura completa)"],
  ["EXPORTACION", "Exportación"],
  ["NO_SUJETA", "No sujeta (p. ej. entradas de eventos fuera de España)"],
] as const

const DESTINATIONS = [
  ["CANARIAS", "Canarias"],
  ["CEUTA_MELILLA", "Ceuta y Melilla"],
  ["UNION_EUROPEA", "Unión Europea"],
  ["ESTADOS_UNIDOS", "Estados Unidos"],
  ["OTRO_PAIS", "Otro país"],
  ["OTRO", "Otro destino"],
] as const

const label = "text-xs font-medium text-muted-foreground block mb-1"
const select = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"

export function SaleInvoiceDialog({
  product,
  onClose,
  onIssued,
}: {
  product: any
  onClose: () => void
  onIssued: (invoice: SaleInvoice) => void
}) {
  const [type, setType] = useState<InvoiceType>("SIMPLIFICADA")
  const [regime, setRegime] = useState<string>(product.fiscalRegime || "")
  const [destination, setDestination] = useState<string>(product.exportDestination || "")
  const [buyer, setBuyer] = useState({ name: "", taxId: "", address: "", country: "España" })
  const [busy, setBusy] = useState(false)

  const price = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(
    Number(product.sellPrice) || 0,
  )
  const needsComplete = regime === "INTRACOMUNITARIA" && type !== "COMPLETA"

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (needsComplete) return
    const series = type === "COMPLETA" ? "FG" : "FS"
    if (
      !(await confirmAction({
        title: "Emitir factura",
        message: `Se emitirá una factura ${type === "COMPLETA" ? "completa" : "simplificada"} de la serie ${series} por ${price}.\n\nMientras tenga factura, la venta no se podrá deshacer ni cambiar de precio, fecha o régimen.`,
        confirmLabel: "Emitir",
      }))
    )
      return

    setBusy(true)
    let invoice: SaleInvoice
    try {
      invoice = await issueInvoice({
        productId: product.id,
        type,
        fiscalRegime: regime,
        exportDestination: regime === "EXPORTACION" && destination ? destination : undefined,
        buyer: type === "COMPLETA" ? buyer : undefined,
      })
    } catch (err) {
      setBusy(false)
      notify(`No se ha emitido la factura.\n${err instanceof Error ? err.message : ""}`, "error")
      return
    }
    try {
      invoice = await storeInvoicePdf(invoice)
    } catch (err) {
      notify(
        `La factura ${invoice.fullNumber} está emitida, pero no se ha podido guardar su PDF.\n${
          err instanceof Error ? err.message : ""
        }\nSe volverá a intentar al pulsar «Ver factura».`,
        "error",
      )
    }
    setBusy(false)
    onIssued(invoice)
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto p-6 rounded-xl bg-card border border-border shadow-2xl text-card-foreground space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight">Emitir factura de venta</h2>
          <p className="text-sm text-muted-foreground">
            {product.name} · {price}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className={label}>Tipo de factura</label>
            <select value={type} onChange={(e) => setType(e.target.value as InvoiceType)} className={select}>
              <option value="SIMPLIFICADA">Simplificada (FS) — particular o marketplace, sin datos del comprador</option>
              <option value="COMPLETA">Completa (FG) — empresa o si el comprador la pide</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className={regime === "EXPORTACION" ? "" : "col-span-2"}>
              <label className={label}>Régimen de la venta</label>
              <select value={regime} onChange={(e) => setRegime(e.target.value)} required className={select}>
                <option value="">Seleccionar régimen</option>
                {REGIMES.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </div>
            {regime === "EXPORTACION" && (
              <div>
                <label className={label}>Destino</label>
                <select value={destination} onChange={(e) => setDestination(e.target.value)} className={select}>
                  <option value="">Sin indicar</option>
                  {DESTINATIONS.map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {needsComplete && (
            <p className="text-xs text-red-500">
              Una entrega intracomunitaria necesita factura completa con el NIF-IVA del comprador.
            </p>
          )}

          {type === "COMPLETA" && (
            <div className="space-y-3 rounded-lg border border-border/60 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Comprador</p>
              <div>
                <label className={label}>Nombre o razón social</label>
                <Input value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} required maxLength={200} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label}>{regime === "INTRACOMUNITARIA" ? "NIF-IVA" : "NIF / CIF"}</label>
                  <Input value={buyer.taxId} onChange={(e) => setBuyer({ ...buyer, taxId: e.target.value })} required maxLength={40} />
                </div>
                <div>
                  <label className={label}>País</label>
                  <Input value={buyer.country} onChange={(e) => setBuyer({ ...buyer, country: e.target.value })} required maxLength={80} />
                </div>
              </div>
              <div>
                <label className={label}>Domicilio fiscal</label>
                <Input value={buyer.address} onChange={(e) => setBuyer({ ...buyer, address: e.target.value })} required maxLength={300} placeholder="Calle, número, CP y población" />
              </div>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            Fecha de expedición: hoy. Fecha de la operación: la de la venta. El número se asigna al emitir.
          </p>

          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" className="flex-1" disabled={busy || needsComplete}>
              {busy ? "Emitiendo…" : "Emitir factura"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
