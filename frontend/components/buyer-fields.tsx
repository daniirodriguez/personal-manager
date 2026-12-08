"use client"

import { Input } from "@/components/ui/input"
import type { Buyer } from "@/lib/sale-invoices"

const label = "text-xs font-medium text-muted-foreground block mb-1"

export const EMPTY_BUYER: Buyer = { name: "", taxId: "", address: "", country: "España" }

/** Campos del comprador de una factura completa (FG). */
export function BuyerFields({
  buyer,
  onChange,
  intracommunity,
  autoFocus,
}: {
  buyer: Buyer
  onChange: (buyer: Buyer) => void
  /** En una entrega intracomunitaria se pide el NIF-IVA (con el prefijo del país). */
  intracommunity?: boolean
  autoFocus?: boolean
}) {
  return (
    <div className="space-y-3">
      <div>
        <label className={label}>Nombre o razón social</label>
        <Input value={buyer.name} onChange={(e) => onChange({ ...buyer, name: e.target.value })} required maxLength={200} autoFocus={autoFocus} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={label}>{intracommunity ? "NIF-IVA (con prefijo del país)" : "NIF / CIF"}</label>
          <Input value={buyer.taxId} onChange={(e) => onChange({ ...buyer, taxId: e.target.value })} required maxLength={40} />
        </div>
        <div>
          <label className={label}>País</label>
          <Input value={buyer.country} onChange={(e) => onChange({ ...buyer, country: e.target.value })} required maxLength={80} />
        </div>
      </div>
      <div>
        <label className={label}>Domicilio fiscal</label>
        <Input value={buyer.address} onChange={(e) => onChange({ ...buyer, address: e.target.value })} required maxLength={300} placeholder="Calle, número, CP y población" />
      </div>
    </div>
  )
}

/** Faltan datos obligatorios del comprador. */
export const buyerIncomplete = (b?: Buyer) => !b || !b.name.trim() || !b.taxId.trim() || !b.address.trim() || !b.country.trim()
