"use client"

import { memo, useLayoutEffect, useRef, useState } from "react"
import type { ComponentProps, MouseEvent, ReactNode, Ref } from "react"
import { Badge } from "@/components/ui/badge"
import { TableCell, TableRow } from "@/components/ui/table"
import { StatusBadge } from "@/components/status-badge"
import { purchaseInvoiceStatus } from "@/lib/fiscal"
import { Banknote, CheckCircle2, CircleDollarSign, FileText, FileWarning, PackageCheck, RefreshCcw, Trash2 } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/* eslint-disable @typescript-eslint/no-explicit-any -- los productos llegan sin tipar desde la API */

// Uno para toda la tabla: crear el formateador es mucho más caro que usarlo.
const EUR = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function fmt(n: number | null) {
  if (n == null) return "—"
  return EUR.format(n)
}

/** Lo que se puede hacer desde una fila. Debe ser siempre el mismo objeto, o se repintan todas. */
export interface RowActions {
  open: (item: any) => void
  setPaid: (id: string, isPaid: boolean, e: MouseEvent) => void
  setCollected: (id: string, isCollected: boolean, e: MouseEvent) => void
  refund: (item: any, e: MouseEvent) => void
  sell: (item: any, e: MouseEvent) => void
  shipped: (item: any, e: MouseEvent) => void
  closeSale: (item: any, e: MouseEvent) => void
  undoSale: (id: string, e: MouseEvent) => void
  viewInvoice: (stored: string) => void
  remove: (id: string, e: MouseEvent) => void
}

type TriggerEvent = "onPointerMove" | "onPointerLeave" | "onPointerDown" | "onFocus" | "onBlur" | "onClick"
type TriggerHandlers = Partial<Record<TriggerEvent, (event: any) => void>>

/**
 * Botón con globo de ayuda. El globo de Radix es caro y hay cientos en la tabla:
 * se monta la primera vez que se usa el botón (ratón, foco o toque). El botón es
 * siempre el mismo elemento, así que no pierde ni el foco ni el primer clic.
 */
function Tip({ label, onClick, className, children }: {
  label: string
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
  className: string
  children: ReactNode
}) {
  const button = useRef<HTMLButtonElement>(null)
  const handlers = useRef<TriggerHandlers | null>(null)
  // Lo ocurrido mientras el globo se monta; se le pasa en cuanto está listo.
  const early = useRef<[TriggerEvent, unknown][]>([])
  const [active, setActive] = useState(false)

  const pass = (name: TriggerEvent, event: unknown) => {
    if (handlers.current) return handlers.current[name]?.(event)
    early.current.push([name, event])
    setActive(true)
  }

  return (
    <>
      <button
        ref={button}
        data-state="closed"
        data-slot="tooltip-trigger"
        className={className}
        onPointerMove={(e) => pass("onPointerMove", e)}
        onPointerLeave={(e) => pass("onPointerLeave", e)}
        onPointerDown={(e) => pass("onPointerDown", e)}
        onFocus={(e) => pass("onFocus", e)}
        onBlur={(e) => pass("onBlur", e)}
        onClick={(e) => {
          onClick?.(e)
          pass("onClick", e)
        }}
      >
        {children}
      </button>
      {active && (
        <Tooltip>
          <TooltipTrigger asChild>
            <TipLink buttonRef={button} handlersRef={handlers} earlyRef={early} />
          </TooltipTrigger>
          <TooltipContent side="top" className="text-xs">{label}</TooltipContent>
        </Tooltip>
      )}
    </>
  )
}

/** No pinta nada: une el globo de Radix con el botón que ya está en la tabla. */
function TipLink({ buttonRef, handlersRef, earlyRef, ref, ...trigger }: {
  buttonRef: { current: HTMLButtonElement | null }
  handlersRef: { current: TriggerHandlers | null }
  earlyRef: { current: [TriggerEvent, unknown][] }
  ref?: Ref<HTMLButtonElement>
} & Omit<ComponentProps<"button">, "ref">) {
  const state = (trigger as Record<string, unknown>)["data-state"] as string
  const describedBy = trigger["aria-describedby"]

  useLayoutEffect(() => {
    if (typeof ref === "function") {
      const clean = ref(buttonRef.current)
      return () => {
        if (typeof clean === "function") clean()
        else ref(null)
      }
    }
    if (ref) ref.current = buttonRef.current
  }, [ref, buttonRef])

  useLayoutEffect(() => {
    handlersRef.current = trigger as TriggerHandlers
    for (const [name, event] of earlyRef.current.splice(0)) handlersRef.current[name]?.(event)
  })

  useLayoutEffect(() => {
    buttonRef.current?.setAttribute("data-state", state)
    if (describedBy) buttonRef.current?.setAttribute("aria-describedby", describedBy)
    else buttonRef.current?.removeAttribute("aria-describedby")
  }, [buttonRef, state, describedBy])

  return null
}

/** Una fila del inventario. Solo se repinta si cambia su artículo. */
export const InventoryRow = memo(function InventoryRow({ item, isAdmin, actions }: {
  item: any
  isAdmin: boolean
  actions: RowActions
}) {
  const totalCost = (item.purchasePrice || 0) + (item.additionalPrice || 0)
  const hasSold = item.sellPrice != null
  const isSaleInProgress = item.status === 'ENVIO' || item.status === 'PENDIENTE' || item.status === 'VENDIDO'
  const isCollected = item.status === 'VENDIDO' || item.isCollected === true
  const profit = hasSold ? item.sellPrice - totalCost : null
  const roi = hasSold && totalCost > 0 ? (profit! / totalCost) * 100 : null

  return (
    <TableRow className="cursor-pointer hover:bg-muted/40 transition-colors" onClick={() => actions.open(item)}>
      <TableCell className="py-3">
        <div className="flex flex-col"><span className="text-sm font-medium text-foreground truncate max-w-56">{item.name}</span><span className="text-xs text-muted-foreground">{item.supplier}</span>
          {item.status === "RESERVA" && (
            <span className="text-xs text-amber-600 dark:text-amber-400">
              {item.reservationReleaseDate
                ? `Lanzamiento: ${new Date(item.reservationReleaseDate).toLocaleDateString("es-ES", { timeZone: "UTC" })}`
                : "Lanzamiento sin fecha"}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className="text-xs text-muted-foreground">{item.category}</TableCell>
      <TableCell><code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">{item.sku}</code></TableCell>
      <TableCell className="text-sm">{item.size}</TableCell>
      <TableCell><StatusBadge status={item.status} /></TableCell>
      <TableCell onClick={(e) => e.stopPropagation()}>
        {isAdmin ? (
          <Tip
            label={item.isPaid ? "Marcar como no pagado" : "Marcar como pagado"}
            onClick={(e) => {
              e.stopPropagation()
              actions.setPaid(item.id, !item.isPaid, e)
            }}
            className={item.isPaid
              ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-500 hover:bg-emerald-500/20"
              : "inline-flex items-center gap-1.5 rounded-full border border-destructive/20 bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive hover:bg-destructive/20"}
          >
            {item.isPaid ? <CheckCircle2 className="size-3.5" /> : <CircleDollarSign className="size-3.5" />}
            {item.isPaid ? "Sí" : "No"}
          </Tip>
        ) : (
          <Badge
            variant="outline"
            className={item.isPaid
              ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
              : "bg-destructive/10 text-destructive border-destructive/20"}
          >
            {item.isPaid ? "Sí" : "No"}
          </Badge>
        )}
      </TableCell>
      <TableCell onClick={(e) => e.stopPropagation()}>
        {item.status === 'DEVOLUCION' && isAdmin ? (
          <Tip
            label="Reembolso recibido: borra el artículo"
            onClick={(e) => actions.refund(item, e)}
            className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-500 hover:bg-amber-500/20"
          >
            <CircleDollarSign className="size-3.5" />
            Pendiente
          </Tip>
        ) : !isSaleInProgress ? (
          <span className="text-muted-foreground">—</span>
        ) : isAdmin && item.status !== 'VENDIDO' ? (
          <Tip
            label={isCollected ? "Marcar como no cobrado" : "Marcar como cobrado"}
            onClick={(e) => {
              e.stopPropagation()
              actions.setCollected(item.id, !isCollected, e)
            }}
            className={isCollected
              ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-500 hover:bg-emerald-500/20"
              : "inline-flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-500 hover:bg-amber-500/20"}
          >
            {isCollected ? <CheckCircle2 className="size-3.5" /> : <CircleDollarSign className="size-3.5" />}
            {isCollected ? "Sí" : "No"}
          </Tip>
        ) : (
          <Badge
            variant="outline"
            className={isCollected
              ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
              : "bg-amber-500/10 text-amber-500 border-amber-500/20"}
          >
            {isCollected ? "Sí" : "No"}
          </Badge>
        )}
      </TableCell>
      <TableCell className="text-sm text-right tabular-nums font-medium">{fmt(totalCost)}</TableCell>
      <TableCell className="text-sm text-right tabular-nums">{fmt(item.sellPrice)}</TableCell>
      <TableCell className="text-sm text-right tabular-nums font-semibold">
        <span className={profit != null && profit > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}>{fmt(profit)}</span>
      </TableCell>
      <TableCell className="text-sm text-right tabular-nums">
        <span className={roi != null && roi > 0 ? "text-emerald-600 dark:text-emerald-400 font-semibold" : "text-muted-foreground"}>{roi != null ? `${roi.toFixed(1)}%` : "—"}</span>
      </TableCell>
      <TableCell className="min-w-48" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-center gap-1">
          {isAdmin && (
            <>
              {(item.status === 'DISPONIBLE' || item.status === 'RESERVA') && (
                <Tip label="Vender" onClick={(e) => actions.sell(item, e)} className="inline-flex items-center justify-center size-7 rounded-md text-emerald-600 hover:bg-emerald-50"><Banknote className="size-3.5" /></Tip>
              )}
              {item.status === 'ENVIO' && (
                <Tip label="Marcar enviado" onClick={(e) => actions.shipped(item, e)} className="inline-flex items-center justify-center size-7 rounded-md text-amber-600 hover:bg-amber-50"><PackageCheck className="size-3.5" /></Tip>
              )}
              {item.status === 'PENDIENTE' && isCollected && (
                <Tip label="Cerrar venta" onClick={(e) => actions.closeSale(item, e)} className="inline-flex items-center justify-center size-7 rounded-md text-cyan-600 hover:bg-cyan-50"><CheckCircle2 className="size-3.5" /></Tip>
              )}
              {(item.status === 'VENDIDO' || item.status === 'PENDIENTE' || item.status === 'ENVIO') && (
                <Tip label="Deshacer venta" onClick={(e) => actions.undoSale(item.id, e)} className="inline-flex items-center justify-center size-7 rounded-md text-muted-foreground hover:bg-muted"><RefreshCcw className="size-3.5" /></Tip>
              )}
            </>
          )}

          {(() => {
            const invoice = purchaseInvoiceStatus(item)
            if (invoice !== "missing" && invoice !== "no-regime") return null
            return (
              <Tip label={invoice === "missing" ? "Falta la factura de compra" : "Falta el régimen de compra"} className="inline-flex items-center justify-center size-7 rounded-md text-red-500 hover:bg-red-500/10">
                <FileWarning className="size-3.5" />
              </Tip>
            )
          })()}

          {item.facturaUrl && (
            <Tip label="Ver factura" onClick={(e) => { e.stopPropagation(); actions.viewInvoice(item.facturaUrl) }} className="inline-flex items-center justify-center size-7 rounded-md text-blue-600 hover:bg-blue-50"><FileText className="size-3.5" /></Tip>
          )}

          {isAdmin && (
            <Tip label="Eliminar" onClick={(e) => actions.remove(item.id, e)} className="inline-flex items-center justify-center size-7 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-50"><Trash2 className="size-3.5" /></Tip>
          )}
        </div>
      </TableCell>
    </TableRow>
  )
})
