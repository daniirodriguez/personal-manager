"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { madridDateString } from "@/lib/fiscal"
import {
  issueInvoice,
  registerManualInvoice,
  storeInvoicePdf,
  uploadInvoicePdf,
  type InvoiceType,
  type SaleInvoice,
} from "@/lib/sale-invoices"
import { notify } from "@/components/feedback"
import { BuyerFields, EMPTY_BUYER } from "@/components/buyer-fields"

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
  const [buyer, setBuyer] = useState(EMPTY_BUYER)
  const [busy, setBusy] = useState(false)
  // «Ya la tengo hecha»: se registra con su número y sus fechas y se sube su PDF.
  const [manual, setManual] = useState(false)
  const [number, setNumber] = useState("")
  const [issueDate, setIssueDate] = useState(() => madridDateString(new Date().toISOString()))
  const [operationDate, setOperationDate] = useState(() =>
    product.accrualDate || product.sellDate ? madridDateString(product.accrualDate ?? product.sellDate) : "",
  )
  const [total, setTotal] = useState(String(product.sellPrice ?? ""))
  const [file, setFile] = useState<File | null>(null)

  const price = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(
    Number(product.sellPrice) || 0,
  )
  const needsComplete = regime === "INTRACOMUNITARIA" && type !== "COMPLETA"
  const series = type === "COMPLETA" ? "FG" : "FS"

  const submitManual = async () => {
    const n = Number(number)
    const amount = Number(total.replace(",", "."))
    if (!Number.isInteger(n) || n < 1) return notify("Indica el número de la factura (por ejemplo, 6 para FG-0006).", "error")
    if (!(amount > 0)) return notify("Indica el importe total de la factura.", "error")
    if (!file) return notify("Elige el PDF de la factura.", "error")
    // Sin segunda confirmación: lo que va a pasar ya se explica encima del botón.
    setBusy(true)
    let invoice: SaleInvoice
    try {
      invoice = await registerManualInvoice({
        productId: product.id,
        type,
        number: n,
        issueDate,
        operationDate,
        total: amount,
        fiscalRegime: regime,
        exportDestination: regime === "EXPORTACION" && destination ? destination : undefined,
        buyer: type === "COMPLETA" ? buyer : undefined,
      })
    } catch (err) {
      setBusy(false)
      notify(`No se ha registrado la factura.\n${err instanceof Error ? err.message : ""}`, "error")
      return
    }
    try {
      invoice = { ...invoice, pdfPath: await uploadInvoicePdf(invoice, file) }
    } catch (err) {
      notify(
        `La factura ${invoice.fullNumber} está registrada, pero su PDF no se ha subido.\n${
          err instanceof Error ? err.message : ""
        }\nSúbelo con «Sustituir PDF» en la ficha.`,
        "error",
      )
    }
    setBusy(false)
    onIssued(invoice)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (needsComplete) return
    if (manual) return submitManual()
    // Sin segunda confirmación: lo que va a pasar ya se explica encima del botón.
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
          <h2 className="text-lg font-semibold tracking-tight">{manual ? "Registrar factura hecha a mano" : "Emitir factura de venta"}</h2>
          <p className="text-sm text-muted-foreground">
            {product.name} · {price}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-border/60 p-1 text-sm">
            {[
              [false, "Emitirla con la app"],
              [true, "Ya la tengo hecha"],
            ].map(([value, text]) => (
              <button
                key={String(value)}
                type="button"
                onClick={() => setManual(value as boolean)}
                className={`rounded-md px-3 py-1.5 font-medium transition-colors ${manual === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
              >
                {text as string}
              </button>
            ))}
          </div>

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
              <BuyerFields buyer={buyer} onChange={setBuyer} intracommunity={regime === "INTRACOMUNITARIA"} />
            </div>
          )}

          {manual ? (
            <div className="space-y-3 rounded-lg border border-border/60 p-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={label}>Número ({type === "COMPLETA" ? "FG" : "FS"}-…)</label>
                  <Input inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} placeholder="6" required />
                </div>
                <div>
                  <label className={label}>Importe total (€)</label>
                  <Input inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} required />
                </div>
                <div>
                  <label className={label}>Fecha de expedición</label>
                  <Input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} required />
                </div>
                <div>
                  <label className={label}>Fecha de la operación</label>
                  <Input type="date" value={operationDate} onChange={(e) => setOperationDate(e.target.value)} required />
                </div>
              </div>
              <div>
                <label className={label}>PDF de la factura</label>
                <Input type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
              </div>
              <p className="text-xs text-muted-foreground">
                Pon los mismos datos que lleva el PDF: con ellos se calculan el IVA y el Excel del trimestre.
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Fecha de expedición: hoy. Fecha de la operación: la de la venta. El número se asigna al emitir.
            </p>
          )}

          {/* Lo que antes pedía una segunda ventana de confirmación */}
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-100/90">
            {manual ? (
              <>
                Se registrará la factura <b>{series}-{(number || "…").padStart(4, "0")}</b>
                {file ? <> con el PDF «{file.name}»</> : null}. Si su número es mayor que el último de la serie {series}, la app seguirá desde él.
              </>
            ) : (
              <>
                Se emitirá una factura {type === "COMPLETA" ? "completa" : "simplificada"} de la serie <b>{series}</b> por <b>{price}</b>.
              </>
            )}{" "}
            Mientras tenga factura, la venta no se podrá deshacer ni cambiar de precio, fecha o régimen.
          </div>

          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" className="flex-1" disabled={busy || needsComplete}>
              {busy
                ? manual ? "Registrando…" : "Emitiendo…"
                : manual ? `Registrar ${series}-${(number || "…").padStart(4, "0")}` : `Emitir factura ${series}`}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
