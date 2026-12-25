// @ts-nocheck
"use client"

import { memo, useState, useEffect, useRef } from "react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/status-badge"
import { supabase } from "@/lib/supabase"
import { apiFetch, describeApiError } from "@/lib/api"
import { todayInMadrid } from "@/lib/dates"
import { invoiceViewUrl, removeInvoiceFileIfUnused } from "@/lib/invoices"
import { LinkInvoiceDialog, type LinkedInvoice } from "@/components/link-invoice-dialog"
import { deleteInvoice, linkProductToInvoice, openInvoicePdf, unlinkProductFromInvoice, uploadInvoicePdf, type InvoiceSummary } from "@/lib/sale-invoices"
import { LinkSaleInvoiceDialog } from "@/components/link-sale-invoice-dialog"
import { SaleInvoiceDialog } from "@/components/sale-invoice-dialog"
import { ChevronDown, Link2, Minus, Plus, Upload } from "lucide-react"
import { calculateSaleTax } from "@/lib/sale-tax"
import { calculatePurchaseTax } from "@/lib/purchase-tax"
import { notify, confirmAction } from "@/components/feedback"

// La pestaña se abre antes de pedir el enlace: si se abriera después de
// esperar, el navegador la bloquearía como ventana emergente.
async function openInvoiceInNewTab(stored: string) {
  const tab = window.open("", "_blank")
  try {
    const url = await invoiceViewUrl(stored)
    if (tab) tab.location.href = url
    else window.location.href = url
  } catch (err) {
    tab?.close()
    notify(err instanceof Error ? err.message : "No se ha podido abrir la factura.", "error")
  }
}

// memo: teclear en el buscador o marcar pagado no repinta la ficha.
export const ItemSheet = memo(function ItemSheet({ 
  item, 
  open, 
  onOpenChange, 
  onSaved,
  beforeSave,
  revertedPaid,
  userRole = 'guest' // 👈 Recibimos el rol desde el componente padre
}: { 
  item: any; 
  open: boolean; 
  onOpenChange: (open: boolean) => void; 
  onSaved?: (saved?: any[]) => void; // con lo que ha devuelto el servidor, si se ha guardado la ficha
  beforeSave?: (id: string) => Promise<boolean | undefined> | undefined; // espera lo pendiente; devuelve el «Pagado» no aceptado
  revertedPaid?: { id: string; isPaid: boolean } | null; // «Pagado» que el servidor no aceptó
  userRole?: string; // 👈 Tipado del rol
}) {
  const isEditing = !!item?.id
  const isGuest = userRole === 'guest' // 👈 Constante para bloquear campos rápidamente

  const [formData, setFormData] = useState({
    name: "",
    category: "",
    sku: "",
    size: "",
    reservationReleaseDate: "",
    status: "DISPONIBLE",
    purchaseDate: todayInMadrid(),
    supplier: "",
    purchaseFiscalRegime: "",
    purchaseVatRate: "",
    purchasePrice: "",
    additionalPrice: "",
    isPaid: true,
    sellPlatform: "",
    paymentMethod: "PLATAFORMA",
    sellDate: todayInMadrid(),
    accrualDate: "",
    sellPrice: "",
    returnEligible: false,
    receivedDate: "",
    returnWindowDays: "",
    salePayout: "",
    outboundShippingCost: "",
    fiscalRegime: "",
    exportDestination: "",
    invoiceRequest: "",
    invoiceRequestNote: "",
    accrualPending: false,
  })

  // Declaramos los estados de la factura SOLO UNA VEZ aquí
  const [facturaFile, setFacturaFile] = useState<File | null>(null)
  // Factura guardada marcada para quitar; se aplica al guardar.
  const [removeFactura, setRemoveFactura] = useState(false)
  // Factura ya subida en otro producto que se reutiliza (mismo pedido con varios artículos).
  const [linkedFactura, setLinkedFactura] = useState<LinkedInvoice | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  // Venta incluida en la factura de otro artículo (undefined: la que trae el producto).
  const [linkedSaleOverride, setLinkedSaleOverride] = useState<InvoiceSummary | null | undefined>(undefined)
  const [saleLinkOpen, setSaleLinkOpen] = useState(false)
  const facturaInputRef = useRef<HTMLInputElement>(null)
  const salePdfInputRef = useRef<HTMLInputElement>(null)
  // Factura de venta emitida desde esta ficha (hasta que se recargue la lista).
  const [issuedInvoice, setIssuedInvoice] = useState<InvoiceSummary | null>(null)
  const [invoiceDialogOpen, setInvoiceDialogOpen] = useState(false)
  // Factura borrada desde esta ficha (hasta que se recargue la lista).
  const [invoiceDeleted, setInvoiceDeleted] = useState(false)
  const [uploading, setUploading] = useState(false)
  // Solo al crear: cuántas fichas idénticas se dan de alta de una vez.
  const [quantity, setQuantity] = useState(1)
  const MAX_COPIES = 50

  useEffect(() => {
    setQuantity(1)
    if (item) {
      setFormData({
        name: item.name || "",
        category: item.category || "",
        sku: item.sku || "",
        size: item.size || "",
        status: item.status || "DISPONIBLE",
        reservationReleaseDate: item.reservationReleaseDate?.split("T")[0] || "",
        purchaseDate: item.purchaseDate ? item.purchaseDate.split("T")[0] : todayInMadrid(),
        supplier: item.supplier || "",
        purchasePrice: item.basePurchasePrice !== undefined ? String(item.basePurchasePrice) : item.purchasePrice ? String(item.purchasePrice) : "",
        additionalPrice: item.extraCosts !== undefined ? String(item.extraCosts) : item.additionalPrice ? String(item.additionalPrice) : "",
        isPaid: item.isPaid ?? true,
        sellPlatform: item.salePlatform || item.sellPlatform || "",
        paymentMethod: (item.salePlatform || item.sellPlatform || "").toLowerCase() === "efectivo" ? "EFECTIVO" : "PLATAFORMA",
        sellDate: item.saleDate ? item.saleDate.split("T")[0] : item.sellDate ? item.sellDate.split("T")[0] : todayInMadrid(),
        accrualDate: item.accrualDate ? item.accrualDate.split("T")[0] : "",
        sellPrice: item.salePrice !== undefined && item.salePrice !== null ? String(item.salePrice) : item.sellPrice ? String(item.sellPrice) : "",
        returnEligible: item.returnEligible ?? false,
        receivedDate: item.receivedDate
          ? item.receivedDate.split("T")[0]
          : "",
        returnWindowDays: item.returnWindowDays != null
          ? String(item.returnWindowDays)
          : "",
        salePayout:
          item.salePayout != null ? String(item.salePayout) : "",
        outboundShippingCost:
          item.outboundShippingCost != null
            ? String(item.outboundShippingCost)
            : "",
        purchaseFiscalRegime: item.purchaseFiscalRegime || "",
        purchaseVatRate: item.purchaseVatRate != null ? String(item.purchaseVatRate) : "",
        fiscalRegime: item.fiscalRegime || "",
        exportDestination: item.exportDestination || "",
        invoiceRequest: item.invoiceRequest || "",
        invoiceRequestNote: item.invoiceRequestNote || "",
        accrualPending: Boolean(item.accrualPending),
      })
      // Limpiamos el archivo al editar otro producto
      setFacturaFile(null) 
      setRemoveFactura(false)
      setLinkedFactura(null)
      setLinkedSaleOverride(undefined)
      setIssuedInvoice(null)
      setInvoiceDialogOpen(false)
      setInvoiceDeleted(false)
    } else {
      // Reset para nuevo artículo
      setFormData({
        name: "",
        category: "",
        sku: "",
        size: "",
        status: "DISPONIBLE",
        reservationReleaseDate: "",
        purchaseDate: todayInMadrid(),
        supplier: "",
        purchaseFiscalRegime: "",
        purchaseVatRate: "",
        purchasePrice: "",
        additionalPrice: "",
        isPaid: true,
        sellPlatform: "",
        paymentMethod: "PLATAFORMA",
        sellDate: todayInMadrid(),
        accrualDate: "",
        sellPrice: "",
        returnEligible: false,
        receivedDate: "",
        returnWindowDays: "",
        salePayout: "",
        outboundShippingCost: "",
        fiscalRegime: "",
        exportDestination: "",
        invoiceRequest: "",
        invoiceRequestNote: "",
        accrualPending: false,
      })
      setFacturaFile(null)
      setRemoveFactura(false)
      setLinkedFactura(null)
      setLinkedSaleOverride(undefined)
    }
  }, [item, open])

  // La ficha se abrió con un «Pagado» aún sin guardar y ha fallado: vuelve a como estaba.
  const [seenReverted, setSeenReverted] = useState(revertedPaid)
  if (revertedPaid !== seenReverted) {
    setSeenReverted(revertedPaid)
    if (open && revertedPaid && revertedPaid.id === item?.id) setFormData((prev) => ({ ...prev, isPaid: revertedPaid.isPaid }))
  }

  const showSellFields = !["DISPONIBLE", "RESERVA", "DEVOLUCION"].includes(formData.status)

  // Una venta con factura emitida no cambia precio, fecha, medio de cobro ni régimen.
  const saleInvoice: InvoiceSummary | null =
    issuedInvoice ?? (invoiceDeleted ? null : item?.saleInvoices?.[0] ?? null)

  const handleDeleteInvoice = async () => {
    if (!saleInvoice) return
    if (
      !(await confirmAction({
        title: `Borrar factura ${saleInvoice.fullNumber}`,
        message: "Se borrarán la factura y su PDF.\n\nSi es la última de su serie, su número se reutilizará en la siguiente. Si no lo es, quedará un hueco en la numeración.",
        confirmLabel: "Borrar",
        destructive: true,
      }))
    )
      return
    try {
      const note = await deleteInvoice(saleInvoice.id)
      setIssuedInvoice(null)
      setInvoiceDeleted(true)
      notify(note, "success")
      if (onSaved) onSaved()
    } catch (err) {
      notify(`No se ha borrado la factura.\n${err instanceof Error ? err.message : ""}`, "error")
    }
  }
  // Sustituye el PDF de la factura de venta por uno hecho a mano (mismo número y datos).
  const handleReplaceSalePdf = async (file: File | undefined) => {
    if (!saleInvoice || !file) return
    if (
      !(await confirmAction({
        title: `Sustituir el PDF de ${saleInvoice.fullNumber}`,
        message: `Se guardará «${file.name}» como PDF de la factura ${saleInvoice.fullNumber}${saleInvoice.pdfPath ? " y se borrará el actual" : ""}.\n\nEl número y los datos de la factura no cambian: asegúrate de que el PDF lleva los mismos.`,
        confirmLabel: "Sustituir",
      }))
    )
      return
    try {
      const pdfPath = await uploadInvoicePdf(saleInvoice, file)
      setIssuedInvoice({ ...saleInvoice, pdfPath })
      notify(`PDF de ${saleInvoice.fullNumber} sustituido.`, "success")
      if (onSaved) onSaved()
    } catch (err) {
      notify(`No se ha sustituido el PDF.\n${err instanceof Error ? err.message : ""}`, "error")
    }
  }
  // Factura de otro artículo en la que está incluida esta venta (varios artículos, una factura).
  const linkedSaleInvoice: InvoiceSummary | null =
    linkedSaleOverride !== undefined ? linkedSaleOverride : (item?.linkedInvoice ?? null)

  const handleLinkSaleInvoice = async (invoice: { id: string; fullNumber: string; type: InvoiceSummary["type"]; pdfPath: string | null }) => {
    setSaleLinkOpen(false)
    try {
      await linkProductToInvoice(invoice.id, item.id)
      setLinkedSaleOverride({ id: invoice.id, fullNumber: invoice.fullNumber, type: invoice.type, pdfPath: invoice.pdfPath })
      notify(`Incluida en la factura ${invoice.fullNumber}.`, "success")
      if (onSaved) onSaved()
    } catch (err) {
      notify(`No se ha podido incluir en la factura.\n${err instanceof Error ? err.message : ""}`, "error")
    }
  }
  const handleUnlinkSaleInvoice = async () => {
    if (!linkedSaleInvoice) return
    if (
      !(await confirmAction({
        title: `Sacar de ${linkedSaleInvoice.fullNumber}`,
        message: `Esta venta dejará de estar incluida en la factura ${linkedSaleInvoice.fullNumber}. La factura no cambia.`,
        confirmLabel: "Sacar",
      }))
    )
      return
    try {
      await unlinkProductFromInvoice(item.id)
      setLinkedSaleOverride(null)
      notify("Venta sacada de la factura.", "success")
      if (onSaved) onSaved()
    } catch (err) {
      notify(`No se ha podido sacar de la factura.\n${err instanceof Error ? err.message : ""}`, "error")
    }
  }

  const saleLocked = isGuest || Boolean(saleInvoice) || Boolean(linkedSaleInvoice)
  const canIssueInvoice =
    !isGuest && isEditing && !saleInvoice && !linkedSaleInvoice &&
    ["ENVIO", "PENDIENTE", "VENDIDO"].includes(item?.status) && Number(item?.sellPrice) > 0 &&
    item?.fiscalRegime !== "NO_APTO" && // venta personal: no lleva factura
    String(item?.sellPlatform || "").toLowerCase() !== "efectivo" // en efectivo, la factura se hace fuera de la app

  const returnTrackingEnabled =
  formData.returnEligible && formData.status !== "VENDIDO"

  const calculateReturnDeadline = () => {
    if (
      !returnTrackingEnabled ||
      !formData.receivedDate ||
      !formData.returnWindowDays
    ) {
      return ""
    }

    const days = Number(formData.returnWindowDays)

    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return ""
    }

    const [year, month, day] = formData.receivedDate.split("-").map(Number)
    const deadline = new Date(year, month - 1, day + days)

    const formattedYear = deadline.getFullYear()
    const formattedMonth = String(deadline.getMonth() + 1).padStart(2, "0")
    const formattedDay = String(deadline.getDate()).padStart(2, "0")

    return `${formattedYear}-${formattedMonth}-${formattedDay}`
  }

  const returnDeadline = calculateReturnDeadline()

  const formatDate = (date: string) => {
    if (!date) return "—"

    const [year, month, day] = date.split("-")
    return `${day}/${month}/${year}`
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isGuest) return // 👈 Bloqueo extra por si un invitado intenta forzar el guardado

    if (formData.purchaseFiscalRegime === "CUSTOM_VAT" && !purchaseTax.isValid) {
      notify("Indica un IVA de compra personalizado entre 0 y 100 %.", "error")
      return
    }

    try {
      setUploading(true) 
      
      // 1. SUBIDA A SUPABASE (Si has seleccionado un archivo)
      const previousFacturaUrl: string | null = item?.facturaUrl || null
      let finalFacturaUrl = removeFactura ? null : previousFacturaUrl
      if (linkedFactura) finalFacturaUrl = linkedFactura.path

      // Se guarda solo la ruta dentro del bucket: el archivo se abre con un
      // enlace temporal, así el bucket puede ser privado.
      const uploadFactura = async (file: File): Promise<string | null> => {
        const fileExt = file.name.split('.').pop()
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`
        const { error } = await supabase.storage.from('invoices').upload(fileName, file)
        if (error) {
          notify("Error subiendo la factura a Supabase: " + error.message, "error")
          return null
        }
        return fileName
      }

      if (facturaFile) {
        const uploaded = await uploadFactura(facturaFile)
        if (!uploaded) return
        finalFacturaUrl = uploaded
      }

      // 2. ENVIAR TODO AL BACKEND DE NESTJS
      const url = isEditing ? `/products/${item.id}` : "/products"
      const method = isEditing ? "PATCH" : "POST"

      const bodyData: any = {
        name: formData.name,
        category: formData.category,
        sku: formData.sku,
        size: formData.size,
        status: formData.status,
        reservationReleaseDate: formData.reservationReleaseDate
          ? `${formData.reservationReleaseDate}T00:00:00.000Z`
          : null,
        purchaseDate: new Date(formData.purchaseDate).toISOString(),
        supplier: formData.supplier,
        purchasePrice: parseFloat(formData.purchasePrice) || 0,
        purchaseFiscalRegime: formData.purchaseFiscalRegime || null,
        purchaseVatRate: formData.purchaseFiscalRegime === "CUSTOM_VAT"
          ? Number(formData.purchaseVatRate)
          : null,
        additionalPrice: formData.additionalPrice ? parseFloat(formData.additionalPrice) : 0,
        isPaid: formData.isPaid,
        location: "CASA",
        facturaUrl: finalFacturaUrl ,
        returnEligible: returnTrackingEnabled,
        receivedDate: returnTrackingEnabled && formData.receivedDate
          ? new Date(`${formData.receivedDate}T12:00:00`).toISOString()
          : null,
        returnWindowDays: returnTrackingEnabled && formData.returnWindowDays
          ? Number(formData.returnWindowDays)
          : null,
        salePayout:
          formData.salePayout !== ""
            ? Number(formData.salePayout)
            : null,

        outboundShippingCost:
          formData.outboundShippingCost !== ""
            ? Number(formData.outboundShippingCost)
            : null,

        fiscalRegime: showSellFields && formData.paymentMethod !== "EFECTIVO"
          ? formData.fiscalRegime || null
          : null,

        exportDestination:
          showSellFields && formData.paymentMethod !== "EFECTIVO" && formData.fiscalRegime === "EXPORTACION"
            ? formData.exportDestination || null
            : null,
      }

      // Con factura emitida, el régimen es el de la factura: no se envía para no
      // pisarlo (en efectivo la ficha lo dejaría vacío).
      if (saleInvoice || linkedSaleInvoice) delete bodyData.fiscalRegime

      if (showSellFields) {
        bodyData.sellPrice = formData.sellPrice ? parseFloat(formData.sellPrice) : null
        bodyData.sellPlatform = formData.paymentMethod === "EFECTIVO" ? "Efectivo" : (formData.sellPlatform || null)
        bodyData.sellDate = formData.sellDate ? new Date(formData.sellDate).toISOString() : null
        bodyData.accrualDate = formData.accrualDate
          ? new Date(formData.accrualDate).toISOString()
          : null
        // Con fecha de devengo puesta, ya no está pendiente.
        bodyData.accrualPending = formData.accrualPending && !formData.accrualDate
      } else {
        bodyData.sellPrice = null
        bodyData.sellPlatform = null
        bodyData.sellDate = null
        bodyData.accrualDate = null
      }

      // Estado de una factura de compra que aún no se tiene. Con archivo, ya no aplica.
      const hasPurchaseInvoice = Boolean(finalFacturaUrl)
      bodyData.invoiceRequest = hasPurchaseInvoice ? null : formData.invoiceRequest || null
      bodyData.invoiceRequestNote = hasPurchaseInvoice || !formData.invoiceRequest ? null : formData.invoiceRequestNote.trim() || null

      // Si el servidor no aceptó el «Pagado» pulsado en la lista, tampoco se guarda desde aquí.
      const revertedTo = isEditing ? await beforeSave?.(item.id) : undefined
      if (revertedTo !== undefined) bodyData.isPaid = revertedTo
      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyData),
      })

      // Copias idénticas: todas comparten el mismo archivo de factura. Quitarla o
      // cambiarla en una no la borra mientras otra ficha la siga usando.
      const copies = !isEditing && res.ok ? Math.min(Math.max(quantity, 1), MAX_COPIES) - 1 : 0
      let created = 1
      const saved: any[] = res.ok ? [await res.json().catch(() => null)] : []
      for (let i = 0; i < copies; i++) {
        const copyRes = await apiFetch("/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(bodyData),
        })
        if (!copyRes.ok) break
        created++
        saved.push(await copyRes.json().catch(() => null))
      }
      if (copies > 0) {
        if (created === copies + 1) notify(`Creadas ${created} fichas de «${formData.name}».`, "success")
        else notify(`Solo se han creado ${created} de ${copies + 1} fichas. Revisa el inventario y añade las que falten.`, "error")
      }

      if (res.ok) {
        // La factura anterior ya no está enlazada (se quitó o se sustituyó):
        // se borra el archivo para no dejarlo huérfano en el almacén.
        // Si otra ficha sigue usando ese archivo, no se borra.
        if (previousFacturaUrl && previousFacturaUrl !== finalFacturaUrl) {
          const result = await removeInvoiceFileIfUnused(previousFacturaUrl, item?.id)
          if (result === "failed") notify("Cambios guardados. La factura anterior ya no está enlazada, pero su archivo no se ha podido borrar del almacén.", "info")
        }
        onOpenChange(false)
        if (onSaved) onSaved(saved)
      } else {
        const err = await res.json()
        notify("Error al guardar: " + JSON.stringify(err.message || err), "error")
      }
    } catch (err) {
      console.error("Error de conexión:", err)
      notify("No se pudo conectar con el servidor.", "error")
    } finally {
      setUploading(false)
    }
  }

  // Al recibir el reembolso, la devolución se cierra borrando el artículo.
  const handleRefundReceived = async () => {
    if (isGuest || !item?.id) return
    const amount = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(Number(item.purchasePrice) || 0)
    if (!(await confirmAction({ title: "Reembolso recibido", message: `¿Has recibido el reembolso de ${amount} por «${item.name}»?\n\nEl artículo se borrará definitivamente del inventario.`, confirmLabel: "Sí, cerrar devolución", destructive: true }))) return
    try {
      await beforeSave?.(item.id)
      const res = await apiFetch(`/products/${item.id}`, { method: "DELETE" })
      if (res.ok) {
        onOpenChange(false)
        if (onSaved) onSaved()
      } else {
        notify("No se pudo cerrar la devolución. " + describeApiError(res.status), "error")
      }
    } catch (err) {
      console.error("Error al cerrar la devolución:", err)
      notify("No se pudo conectar con el servidor.", "error")
    }
  }

  const pPrice = parseFloat(formData.purchasePrice) || 0
  const eCost = parseFloat(formData.additionalPrice) || 0
  const shippingCost = parseFloat(formData.outboundShippingCost) || 0
  const purchaseTax = calculatePurchaseTax(
    pPrice,
    formData.purchaseFiscalRegime,
    formData.purchaseVatRate !== "" ? Number(formData.purchaseVatRate) : null,
  )
  const totalCost = pPrice + eCost + shippingCost
  const netTotalCost = purchaseTax.netPrice + eCost + shippingCost
  const sPrice = parseFloat(formData.sellPrice) || 0
  const isReturnInProgress = formData.status === "DEVOLUCION"
  const expectedRefund = pPrice
  const profit = !isReturnInProgress && showSellFields && formData.sellPrice !== "" ? sPrice - totalCost : null
  const roi = !isReturnInProgress && showSellFields && formData.sellPrice !== "" && totalCost > 0 ? (profit! / totalCost) * 100 : null

  const vatCalculation = showSellFields && formData.sellPrice !== ""
    ? calculateSaleTax({
        purchasePrice: pPrice,
        additionalPrice: eCost,
        outboundShippingCost: shippingCost,
        sellPrice: sPrice,
        purchaseFiscalRegime: formData.purchaseFiscalRegime,
        purchaseVatRate: formData.purchaseVatRate !== "" ? Number(formData.purchaseVatRate) : null,
        fiscalRegime: formData.fiscalRegime,
      }, formData.paymentMethod === "EFECTIVO")
    : null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="max-w-none overflow-y-auto bg-[oklch(0.2_0.026_236)] p-4 pt-[max(1rem,env(safe-area-inset-top))] text-foreground shadow-[var(--shadow-pop)] sm:p-6 data-[side=right]:w-full data-[side=right]:max-sm:border-0 data-[side=right]:sm:inset-y-3 data-[side=right]:sm:right-3 data-[side=right]:sm:h-auto data-[side=right]:sm:max-w-[min(70vw,880px)] data-[side=right]:sm:rounded-[22px] data-[side=right]:sm:border data-[side=right]:sm:border-[var(--rim)]">
        <SheetHeader className="space-y-1 mb-6">
          <div className="flex items-center gap-2">
            <StatusBadge status={formData.status} />
            <span className="text-xs font-mono text-muted-foreground">{isEditing ? item?.sku : "NUEVO"}</span>
          </div>
          <SheetTitle className="text-xl font-bold tracking-tight">
            {isEditing ? formData.name || "Editar Artículo" : "Añadir Nuevo Artículo"}
          </SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            {isGuest 
              ? "Modo lectura activa. Los datos están protegidos contra edición." 
              : isEditing 
                ? "Detalle y edición del artículo en inventario." 
                : "Rellena los datos para registrar una nueva adquisición."}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* CANTIDAD: solo al crear, para dar de alta varias unidades iguales */}
          {!isEditing && !isGuest && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-background/40 px-4 py-3">
              <div className="min-w-0 flex-1">
                <label htmlFor="item-quantity" className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">Cantidad</label>
                <p className="text-xs text-muted-foreground">
                  {quantity > 1 ? `Se crearán ${quantity} fichas idénticas.` : "Si compras varias unidades iguales, sube la cantidad."}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button type="button" variant="outline" size="icon" className="size-9 rounded-xl" aria-label="Una menos" disabled={quantity <= 1} onClick={() => setQuantity((q) => Math.max(q - 1, 1))}>
                  <Minus className="size-4" />
                </Button>
                <Input
                  id="item-quantity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_COPIES}
                  value={quantity}
                  onChange={(e) => setQuantity(Math.min(Math.max(Math.trunc(Number(e.target.value)) || 1, 1), MAX_COPIES))}
                  className="h-9 w-16 bg-background text-center tabular-nums text-foreground"
                />
                <Button type="button" variant="outline" size="icon" className="size-9 rounded-xl" aria-label="Una más" disabled={quantity >= MAX_COPIES} onClick={() => setQuantity((q) => Math.min(q + 1, MAX_COPIES))}>
                  <Plus className="size-4" />
                </Button>
              </div>
            </div>
          )}

          {/* DATOS GENERALES */}
          <details open className="group/section space-y-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Datos Generales</h3>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open/section:rotate-180" />
            </summary>
            
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Nombre</label>
              <Input
                disabled={isGuest}
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
                placeholder="Ej. Nike Air Jordan 1..."
                className="bg-background text-foreground disabled:opacity-60"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Categoría</label>
                <Input
                  disabled={isGuest}
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  required
                  placeholder="Sneakers / Streetwear"
                  className="bg-background text-foreground disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Talla</label>
                <Input
                  disabled={isGuest}
                  value={formData.size}
                  onChange={(e) => setFormData({ ...formData, size: e.target.value })}
                  required
                  placeholder="US 9.5 / L / OS"
                  className="bg-background text-foreground disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">SKU</label>
                <Input
                  disabled={isGuest}
                  value={formData.sku}
                  onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                  required
                  placeholder="DZ5485-612"
                  className="bg-background text-foreground font-mono disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Estado</label>
                <select
                  disabled={isGuest}
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  className="w-h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus:ring-1 focus:ring-ring disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <option value="DISPONIBLE">DISPONIBLE</option>
                  <option value="RESERVA">RESERVA</option>
                  <option value="ENVIO">ENVÍO</option>
                  <option value="PENDIENTE">PENDIENTE</option>
                  <option value="VENDIDO">VENDIDO</option>
                  <option value="DEVOLUCION">DEVOLUCIÓN</option>
                </select>
              </div>
            </div>
            {formData.status === "RESERVA" && (
              <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
                <h3 className="text-sm font-semibold text-amber-700 dark:text-amber-400">Lanzamiento de la reserva</h3>
                <div>
                  <label htmlFor="reservation-release-date" className="mb-1 block text-xs font-medium text-muted-foreground">Fecha prevista de lanzamiento</label>
                  <Input
                    id="reservation-release-date"
                    type="date"
                    disabled={isGuest}
                    value={formData.reservationReleaseDate}
                    onChange={(e) => setFormData({ ...formData, reservationReleaseDate: e.target.value })}
                    className="bg-background text-foreground disabled:opacity-60"
                  />
                </div>
                <p className="text-xs text-muted-foreground">Recibirás un correo 50 días antes para preparar la preventa. Si quedan menos de 50 días, se enviará en la siguiente revisión diaria a las 09:00 (hora de Madrid). Solo se avisa mientras el producto siga en Reserva.</p>
                {formData.reservationReleaseDate && (
                  <p className="text-sm font-medium text-amber-700 dark:text-amber-400">Lanzamiento previsto: {formatDate(formData.reservationReleaseDate)}</p>
                )}
              </div>
            )}
            {isReturnInProgress && (
              <div className="mt-4 rounded-2xl border-2 border-red-500/60 bg-red-500/15 px-5 py-8 text-center sm:px-8 sm:py-10">
                <h3 className="text-lg font-bold text-red-700 dark:text-red-400">Importe a devolver</h3>
                <p className="mt-3 text-4xl font-extrabold tabular-nums tracking-tight text-red-700 sm:text-5xl dark:text-red-400">
                  {new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(expectedRefund)}
                </p>
                <p className="mt-3 text-sm text-red-700 dark:text-red-300">Precio de compra pendiente de recuperar.</p>
                {!isGuest && isEditing && item?.status === "DEVOLUCION" && (
                  <Button
                    type="button"
                    onClick={handleRefundReceived}
                    className="mt-5 bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    Reembolso recibido
                  </Button>
                )}
              </div>
            )}
          </details>

          {/* COMPRA */}
          {!isReturnInProgress && (
          <details open className="group/section space-y-3 pt-2 border-t border-border/50">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Compra</h3>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open/section:rotate-180" />
            </summary>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Fecha de compra</label>
                <Input
                  disabled={isGuest}
                  type="date"
                  value={formData.purchaseDate}
                  onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                  required
                  className="bg-background text-foreground disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Proveedor</label>
                <Input
                  disabled={isGuest}
                  value={formData.supplier}
                  onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                  required
                  placeholder="StockX, Vinted..."
                  className="bg-background text-foreground disabled:opacity-60"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Precio del producto, IVA incluido (€)</label>
                <Input
                  disabled={isGuest}
                  type="number"
                  step="0.01"
                  value={formData.purchasePrice}
                  onChange={(e) => setFormData({ ...formData, purchasePrice: e.target.value })}
                  required
                  placeholder="0.00"
                  className="bg-background text-foreground disabled:opacity-60"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Gastos extra (€)</label>
                <Input
                  disabled={isGuest}
                  type="number"
                  step="0.01"
                  value={formData.additionalPrice}
                  onChange={(e) => setFormData({ ...formData, additionalPrice: e.target.value })}
                  placeholder="0.00"
                  className="bg-background text-foreground disabled:opacity-60"
                />
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-border/60 bg-muted/20 p-3">
              <div>
                <label htmlFor="purchase-fiscal-regime" className="text-xs font-medium text-muted-foreground block mb-1">Tributación de la compra</label>
                <select
                  id="purchase-fiscal-regime"
                  disabled={isGuest}
                  value={formData.purchaseFiscalRegime}
                  onChange={(e) => setFormData({ ...formData, purchaseFiscalRegime: e.target.value, purchaseVatRate: "" })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground disabled:opacity-60"
                >
                  <option value="">Sin indicar</option>
                  <option value="REBU">REBU — coste íntegro</option>
                  <option value="GENERAL_21">IVA 21 %</option>
                  <option value="CUSTOM_VAT">IVA personalizado</option>
                  <option value="IMPORT_EXEMPT">Importación / exención de IVA</option>
                  <option value="VAT_0">VAT 0</option>
                  <option value="NO_APTO">No apto — IVA no deducible, coste íntegro</option>
                </select>
              </div>
              {formData.purchaseFiscalRegime === "CUSTOM_VAT" && (
                <div>
                  <label htmlFor="purchase-vat-rate" className="text-xs font-medium text-muted-foreground block mb-1">IVA de compra (%)</label>
                  <Input
                    id="purchase-vat-rate"
                    disabled={isGuest}
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    required
                    value={formData.purchaseVatRate}
                    onChange={(e) => setFormData({ ...formData, purchaseVatRate: e.target.value })}
                    placeholder="Por ejemplo: 10"
                    className="bg-background text-foreground disabled:opacity-60"
                  />
                </div>
              )}
              {!purchaseTax.isValid ? (
                <p className="text-xs text-muted-foreground">Indica el porcentaje para calcular el desglose.</p>
              ) : (
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between gap-3"><span className="text-muted-foreground">IVA incluido del producto</span><span className="tabular-nums">{purchaseTax.vat.toFixed(2)} €</span></div>
                  <div className="flex justify-between gap-3"><span className="text-muted-foreground">Coste del producto tras desglose</span><span className="font-medium tabular-nums">{purchaseTax.netPrice.toFixed(2)} €</span></div>
                  <div className="flex justify-between gap-3"><span className="text-muted-foreground">Coste con extras y envío</span><span className="font-medium tabular-nums">{netTotalCost.toFixed(2)} €</span></div>
                </div>
              )}
              <p className="text-xs text-muted-foreground">Introduce el precio del producto con IVA incluido y sin envío ni extras. Solo se extrae IVA con las opciones IVA 21 % e IVA personalizado; las demás conservan el coste íntegro.</p>
            </div>

            <div className={`flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50 ${isGuest ? 'opacity-60 cursor-not-allowed' : ''}`}>
              <div>
                <span className="text-sm font-medium text-foreground block">Pagado</span>
                <span className="text-xs text-muted-foreground">Marca si la compra ya ha sido abonada.</span>
              </div>
              <input
                disabled={isGuest}
                type="checkbox"
                checked={formData.isPaid}
                onChange={(e) => setFormData({ ...formData, isPaid: e.target.checked })}
                className="size-4 rounded border-input accent-emerald-500 cursor-pointer disabled:cursor-not-allowed"
              />
            </div>
            
            
            {/* SUBIDA DE FACTURA */}
            <div className="pt-2">
              <label className="text-xs font-medium text-muted-foreground block mb-1">
                Factura o Ticket de Compra
              </label>

              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="factura-file"
                  ref={facturaInputRef}
                  disabled={isGuest}
                  type="file"
                  accept=".pdf,image/*"
                  onChange={(e) => {
                    setFacturaFile(e.target.files?.[0] || null)
                    setRemoveFactura(false)
                    setLinkedFactura(null)
                  }}
                  className="sr-only"
                />

                <label
                  htmlFor="factura-file"
                  className={`flex min-h-20 flex-1 items-center gap-3 rounded-lg border border-dashed border-border bg-background/60 px-4 transition-colors ${
                    isGuest
                      ? "cursor-not-allowed opacity-60"
                      : "cursor-pointer hover:border-emerald-500/50 hover:bg-emerald-500/5"
                  }`}
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <Upload className="size-5" />
                  </span>

                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm font-medium text-foreground">
                      Seleccionar factura o ticket
                    </span>

                    <span className="truncate text-xs text-muted-foreground">
                      {facturaFile
                        ? facturaFile.name
                        : linkedFactura
                          ? `Vinculada: ${linkedFactura.label}`
                          : removeFactura
                          ? "La factura actual se quitará al guardar"
                          : "PDF, JPG, PNG u otra imagen"}
                    </span>
                  </span>
                </label>

                {!isGuest && !facturaFile && !linkedFactura && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-20 gap-2 px-5 text-xs"
                    onClick={() => setLinkOpen(true)}
                    title="Usar la factura de otro producto del mismo pedido"
                  >
                    <Link2 className="size-4" />
                    Vincular factura
                  </Button>
                )}

                {linkedFactura && !isGuest && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-20 px-5 text-xs"
                      onClick={() => openInvoiceInNewTab(linkedFactura.path)}
                    >
                      Ver vinculada
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-20 px-5 text-xs"
                      onClick={() => setLinkedFactura(null)}
                    >
                      Quitar vínculo
                    </Button>
                  </>
                )}

                {facturaFile && !isGuest && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-20 px-5 text-xs"
                    onClick={() => {
                      setFacturaFile(null)
                      if (facturaInputRef.current) facturaInputRef.current.value = ""
                    }}
                  >
                    Descartar archivo
                  </Button>
                )}

                {isEditing && item?.facturaUrl && !removeFactura && !facturaFile && !linkedFactura && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-20 px-5 text-xs"
                    onClick={() => openInvoiceInNewTab(item.facturaUrl)}
                  >
                    Ver actual
                  </Button>
                )}

                {isEditing && item?.facturaUrl && !isGuest && !facturaFile && !linkedFactura && (
                  removeFactura ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-20 px-5 text-xs"
                      onClick={() => setRemoveFactura(false)}
                    >
                      Deshacer
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-20 px-5 text-xs text-red-500 hover:text-red-600 hover:bg-red-500/10"
                      onClick={() => setRemoveFactura(true)}
                    >
                      Quitar factura
                    </Button>
                  )
                )}
              </div>

              {/* Sin factura todavía: pedida (o se emite más tarde, como en una reserva) o que no la emiten */}
              {!facturaFile && !linkedFactura && (!item?.facturaUrl || removeFactura) && (
                <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,14rem)_1fr]">
                  <select
                    disabled={isGuest}
                    aria-label="Estado de la factura de compra"
                    value={formData.invoiceRequest}
                    onChange={(e) => setFormData({ ...formData, invoiceRequest: e.target.value })}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground disabled:opacity-60"
                  >
                    <option value="">Sin factura</option>
                    <option value="PEDIDA">Pedida, pendiente de recibir</option>
                    <option value="NO_DISPONIBLE">El vendedor no la emite</option>
                  </select>
                  {formData.invoiceRequest && (
                    <Input
                      disabled={isGuest}
                      value={formData.invoiceRequestNote}
                      maxLength={300}
                      onChange={(e) => setFormData({ ...formData, invoiceRequestNote: e.target.value })}
                      placeholder={formData.invoiceRequest === "PEDIDA" ? "Ej.: pedida el 20/12 · reserva, se emite al enviarla en abril" : "Ej.: Riot no emite factura"}
                      className="bg-background text-foreground disabled:opacity-60"
                    />
                  )}
                </div>
              )}
            </div>

            {/* DEVOLUCIONES */}
            <details open className="group/dev space-y-3 pt-4 border-t border-border/50">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Devoluciones
                </h3>

                <p className="text-xs text-muted-foreground mt-1">
                  Controla el plazo para devolver el artículo al proveedor.
                </p>
              </div>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open/dev:rotate-180" />
            </summary>

              <div
                className={`flex items-center justify-between gap-4 p-3 rounded-lg bg-muted/40 border border-border/50 ${
                  isGuest ? "opacity-60" : ""
                }`}
              >
                <div>
                  <span className="text-sm font-medium text-foreground block">
                    Admite devolución
                  </span>

                  <span className="text-xs text-muted-foreground">
                    Activar el seguimiento y los avisos por correo.
                  </span>
                </div>

                <input
                  type="checkbox"
                  checked={returnTrackingEnabled}
                  disabled={isGuest || formData.status === "VENDIDO"}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      returnEligible: e.target.checked,
                    })
                  }
                  className="size-4 rounded border-input accent-emerald-500 cursor-pointer"
                />
              </div>

              {returnTrackingEnabled && (
                <div className="space-y-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 animate-in fade-in-50 duration-200">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-muted-foreground block mb-1">
                        Fecha de recepción
                      </label>

                      <Input
                        disabled={isGuest}
                        type="date"
                        value={formData.receivedDate}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            receivedDate: e.target.value,
                          })
                        }
                        required={returnTrackingEnabled}
                        className="bg-background text-foreground disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-medium text-muted-foreground block mb-1">
                        Plazo (días)
                      </label>

                      <Input
                        disabled={isGuest}
                        type="number"
                        min="1"
                        max="365"
                        step="1"
                        value={formData.returnWindowDays}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            returnWindowDays: e.target.value,
                          })
                        }
                        required={returnTrackingEnabled}
                        placeholder="Ej. 30"
                        className="bg-background text-foreground disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div className="rounded-lg border border-border/50 bg-background/70 p-3">
                    <span className="text-xs text-muted-foreground block">
                      Fecha límite de devolución
                    </span>

                    <span className="text-base font-bold text-emerald-500 block mt-1">
                      {returnDeadline
                        ? formatDate(returnDeadline)
                        : "Introduce la fecha y un plazo válido"}
                    </span>

                    <p className="text-xs text-muted-foreground mt-2">
                      Recibirás avisos por correo 7 y 3 días antes de la fecha límite.
                    </p>
                  </div>
                </div>
              )}

              {formData.status === "VENDIDO" && (
                <p className="text-xs text-muted-foreground">
                  El seguimiento de devoluciones está desactivado para los productos vendidos.
                </p>
              )}
            </details>

          </details>

          
          )}

          {/* VENTA (Si aplica) */}
          {showSellFields && (
            <details open className="group/section space-y-3 pt-2 border-t border-border/50 animate-in fade-in-50 duration-200">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Venta
              </h3>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open/section:rotate-180" />
            </summary>

              {/* Factura de venta */}
              {linkedSaleInvoice && !saleInvoice && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
                  <div className="text-sm">
                    <span className="font-medium">Incluida en la factura {linkedSaleInvoice.fullNumber}</span>
                    <span className="block text-xs text-muted-foreground">
                      Va en la misma factura que otro artículo: la venta no se puede deshacer ni cambiar de precio, fecha o régimen.
                    </span>
                  </div>
                  {!isGuest && (
                    <div className="flex shrink-0 flex-wrap justify-end gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => openInvoicePdf(linkedSaleInvoice)}>
                        Ver factura
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={handleUnlinkSaleInvoice}>
                        Sacar de la factura
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {(saleInvoice || canIssueInvoice) && (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
                  <div className="text-sm">
                    {saleInvoice ? (
                      <>
                        <span className="font-medium">Factura {saleInvoice.fullNumber}</span>
                        <span className="block text-xs text-muted-foreground">
                          Emitida: la venta no se puede deshacer ni cambiar de precio, fecha o régimen.
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Venta sin factura emitida.</span>
                    )}
                  </div>
                  {saleInvoice ? (
                    !isGuest && (
                      <div className="flex shrink-0 flex-wrap justify-end gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => openInvoicePdf(saleInvoice)}>
                          Ver factura
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => salePdfInputRef.current?.click()} title="Subir un PDF hecho a mano en lugar del actual">
                          Sustituir PDF
                        </Button>
                        <input
                          ref={salePdfInputRef}
                          type="file"
                          accept="application/pdf,.pdf"
                          className="hidden"
                          onChange={(e) => {
                            void handleReplaceSalePdf(e.target.files?.[0])
                            e.target.value = ""
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                          onClick={handleDeleteInvoice}
                        >
                          Borrar
                        </Button>
                      </div>
                    )
                  ) : (
                    <div className="flex shrink-0 flex-wrap justify-end gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => setSaleLinkOpen(true)} title="Va en la misma factura que otro artículo vendido junto a este">
                        Incluir en factura
                      </Button>
                      <Button type="button" size="sm" onClick={() => setInvoiceDialogOpen(true)}>
                        Emitir factura
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Medio de cobro y fecha de venta */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">
                    Medio de cobro
                  </label>
                  <select
                    disabled={saleLocked}
                    value={formData.paymentMethod}
                    onChange={(e) => {
                      const paymentMethod = e.target.value
                      setFormData({
                        ...formData,
                        paymentMethod,
                        // En este ERP, el efectivo no utiliza desglose fiscal por régimen.
                        // Al volver a plataforma se deberá seleccionar el régimen de nuevo.
                        fiscalRegime: paymentMethod === "EFECTIVO" ? "" : formData.fiscalRegime,
                        exportDestination: paymentMethod === "EFECTIVO" ? "" : formData.exportDestination,
                        sellPlatform: paymentMethod === "EFECTIVO" ? "Efectivo" : (formData.sellPlatform === "Efectivo" ? "" : formData.sellPlatform),
                      })
                    }}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground disabled:opacity-60"
                  >
                    <option value="PLATAFORMA">Plataforma / transferencia</option>
                    <option value="EFECTIVO">Efectivo</option>
                  </select>
                </div>

                {formData.paymentMethod === "PLATAFORMA" ? (
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">
                      Plataforma de venta
                    </label>
                    <Input
                      disabled={saleLocked}
                      value={formData.sellPlatform}
                      onChange={(e) =>
                        setFormData({ ...formData, sellPlatform: e.target.value })
                      }
                      required={showSellFields}
                      placeholder="Wallapop, Vinted..."
                      className="bg-background text-foreground disabled:opacity-60"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">
                      Plataforma de venta
                    </label>
                    <div className="flex h-10 items-center rounded-md border border-input bg-muted/40 px-3 text-sm text-muted-foreground">
                      Efectivo (automático)
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">
                    Fecha de venta
                  </label>
                  <Input
                    disabled={saleLocked}
                    type="date"
                    value={formData.sellDate}
                    onChange={(e) =>
                      setFormData({ ...formData, sellDate: e.target.value })
                    }
                    required={showSellFields}
                    className="bg-background text-foreground disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Precio de venta */}
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">
                  Precio de venta (€)
                </label>
                <Input
                  disabled={saleLocked}
                  type="number"
                  step="0.01"
                  value={formData.sellPrice}
                  onChange={(e) =>
                    setFormData({ ...formData, sellPrice: e.target.value })
                  }
                  required={showSellFields}
                  placeholder="0.00"
                  className="bg-background text-foreground font-bold text-emerald-500 disabled:opacity-60"
                />
              </div>

              {/* Envío de salida */}
              <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">
                    Envío pagado por ti (€)
                  </label>
                  <Input
                    disabled={isGuest}
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.outboundShippingCost}
                    onChange={(e) =>
                      setFormData({ ...formData, outboundShippingCost: e.target.value })
                    }
                    placeholder="0.00"
                    className="bg-background text-foreground disabled:opacity-60"
                  />
                <p className="text-xs text-muted-foreground mt-1">
                  Opcional. Se resta del beneficio.
                </p>
              </div>

              {/* Fecha de devengo */}
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">
                  Fecha de devengo
                </label>
                <Input
                  disabled={isGuest}
                  type="date"
                  value={formData.accrualDate}
                  onChange={(e) =>
                    setFormData({ ...formData, accrualDate: e.target.value })
                  }
                  className="bg-background text-foreground disabled:opacity-60"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Opcional. Si la dejas vacía, se utilizará la fecha de venta como alternativa en el cálculo de DAC7.
                </p>
                {!formData.accrualDate && (
                  <label className="mt-2 flex items-start gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      disabled={isGuest}
                      checked={formData.accrualPending}
                      onChange={(e) => setFormData({ ...formData, accrualPending: e.target.checked })}
                      className="mt-0.5 size-4 accent-primary"
                    />
                    <span>
                      <b className="font-medium text-foreground">Devengo pendiente</b>: aún sin entregar ni cobrar (por ejemplo, entradas). No cuenta en ningún trimestre ni pide factura hasta que pongas su fecha de devengo.
                    </span>
                  </label>
                )}
              </div>

              {/* Resumen financiero en tiempo real */}
              <div className="grid grid-cols-3 gap-2 pt-2">
                <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 text-center">
                  <span className="text-[10px] text-muted-foreground block uppercase">
                    Coste total
                  </span>
                  <span className="text-sm font-bold text-foreground">
                    {totalCost.toFixed(2)} €
                  </span>
                </div>

                <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 text-center">
                  <span className="text-[10px] text-muted-foreground block uppercase">
                    Beneficio antes de IVA
                  </span>
                  <span
                    className={`text-sm font-bold ${
                      profit !== null && profit > 0
                        ? "text-emerald-500"
                        : "text-muted-foreground"
                    }`}
                  >
                    {profit !== null
                      ? `${profit > 0 ? "+" : ""}${profit.toFixed(2)} €`
                      : "—"}
                  </span>
                </div>

                <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 text-center">
                  <span className="text-[10px] text-muted-foreground block uppercase">
                    ROI
                  </span>
                  <span
                    className={`text-sm font-bold ${
                      roi !== null && roi > 0
                        ? "text-cyan-500"
                        : "text-muted-foreground"
                    }`}
                  >
                    {roi !== null
                      ? `${roi > 0 ? "+" : ""}${roi.toFixed(1)}%`
                      : "—"}
                  </span>
                </div>
              </div>

              {/* Régimen fiscal: no editable cuando el medio de cobro es efectivo */}
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">
                  Régimen fiscal
                </label>
                <select
                  value={formData.paymentMethod === "EFECTIVO" ? "" : formData.fiscalRegime}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      fiscalRegime: e.target.value,
                      exportDestination:
                        e.target.value === "EXPORTACION"
                          ? formData.exportDestination
                          : "",
                    })
                  }
                  disabled={saleLocked || formData.paymentMethod === "EFECTIVO"}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                >
                  <option value="">{formData.paymentMethod === "EFECTIVO" ? "No aplicable según criterio de efectivo" : "Seleccionar régimen fiscal"}</option>
                  <option value="REBU">REBU</option>
                  <option value="GENERAL_21">Régimen general — 21 %</option>
                  <option value="GENERAL_10">Régimen general — 10 %</option>
                  <option value="INTRACOMUNITARIA">Intracomunitaria</option>
                  <option value="EXPORTACION">Exportación</option>
                  <option value="NO_SUJETA">No sujeta (eventos fuera de España)</option>
                  <option value="NO_APTO">No apto — venta personal, no es del negocio (sin factura)</option>
                </select>
              </div>

              {/* Destino: solo aparece en exportaciones */}
              {formData.paymentMethod !== "EFECTIVO" && formData.fiscalRegime === "EXPORTACION" && (
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">
                    Destino de exportación
                  </label>
                  <select
                    value={formData.exportDestination}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        exportDestination: e.target.value,
                      })
                    }
                    disabled={saleLocked}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  >
                    <option value="">Seleccionar destino</option>
                    <option value="CANARIAS">Canarias</option>
                    <option value="CEUTA_MELILLA">Ceuta y Melilla</option>
                    <option value="UNION_EUROPEA">Unión Europea</option>
                    <option value="ESTADOS_UNIDOS">Estados Unidos</option>
                    <option value="OTRO_PAIS">Otro país</option>
                    <option value="OTRO">Otro destino</option>
                  </select>
                </div>
              )}

              {/* Desglose fiscal y beneficio estimado tras IVA */}
              {showSellFields && formData.sellPrice !== "" && (
                <div className="mt-4 rounded-xl border border-border/60 bg-muted/20 p-4 space-y-3">
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">Desglose de la venta</h4>
                    <p className="text-xs text-muted-foreground mt-1">
                      {formData.paymentMethod === "EFECTIVO"
                        ? "Cobro en efectivo: se aplica el criterio interno de mostrar IVA de venta a 0 €; el desglose de compra se calcula por separado."
                        : "Cálculo automático según el régimen fiscal seleccionado."}
                    </p>
                  </div>

                  {!vatCalculation ? (
                    <p className="text-sm text-muted-foreground">
                      Selecciona la tributación de compra y venta, y completa el porcentaje si usas IVA personalizado, para calcular el beneficio después de IVA.
                    </p>
                  ) : (
                    <>
                      <div className="space-y-2 text-sm">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-muted-foreground">Precio de venta</span>
                          <span className="font-medium tabular-nums">{sPrice.toFixed(2)} €</span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-muted-foreground">Coste de compra tras desglose de IVA</span>
                          <span className="font-medium tabular-nums">−{purchaseTax.netPrice.toFixed(2)} €</span>
                        </div>
                        {eCost > 0 && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-muted-foreground">Costes adicionales</span>
                            <span className="font-medium tabular-nums">−{eCost.toFixed(2)} €</span>
                          </div>
                        )}
                        {shippingCost > 0 && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-muted-foreground">Envío asumido por ti</span>
                            <span className="font-medium tabular-nums">−{shippingCost.toFixed(2)} €</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-2">
                          <span className="text-muted-foreground">{vatCalculation.description}</span>
                          <span className="font-medium tabular-nums">−{vatCalculation.vat.toFixed(2)} €</span>
                        </div>
                      </div>

                      <div className="rounded-lg border border-border/60 bg-background/70 p-3">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-sm font-medium">Beneficio estimado después de IVA</span>
                          <span className={`text-lg font-bold tabular-nums ${vatCalculation.netProfit >= 0 ? "text-emerald-500" : "text-red-500"}`}>
                            {vatCalculation.netProfit.toFixed(2)} €
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-2">
                          Utiliza el coste de compra tras el desglose de IVA y resta el IVA estimado de la venta. Los extras y el envío se mantienen íntegros. No incluye IRPF ni otros costes no registrados.
                        </p>
                      </div>

                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        {vatCalculation.warning}
                      </p>
                    </>
                  )}
                </div>
              )}
            </details>
          )}


          {/* BOTONES DE ACCIÓN */}
          <div className="sticky bottom-0 z-10 -mx-4 flex items-center gap-3 border-t border-border bg-[oklch(0.2_0.026_236)] px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6">
            <Button
              type="button"
              variant="outline"
              className="flex-1 bg-transparent border-border hover:bg-muted"
              onClick={() => onOpenChange(false)}
            >
              {isGuest ? "Cerrar visor" : "Cancelar"}
            </Button>
            
            {/* Ocultamos el botón si es invitado */}
            {!isGuest && (
              <Button type="submit" disabled={uploading} className="flex-1 font-medium">
                {uploading ? "Guardando..." : !isEditing && quantity > 1 ? `Crear ${quantity} fichas` : "Guardar"}
              </Button>
            )}
          </div>
        </form>
        {/* Dentro de la ficha: así queda por encima de ella y se puede usar (la ficha es modal). */}
        {saleLinkOpen && item && (
        <LinkSaleInvoiceDialog
          sellDate={item.accrualDate ?? item.sellDate}
          sellPlatform={item.sellPlatform}
          onClose={() => setSaleLinkOpen(false)}
          onPick={(invoice) => void handleLinkSaleInvoice(invoice)}
        />
      )}
      {linkOpen && (
        <LinkInvoiceDialog
          productId={item?.id}
          supplier={formData.supplier}
          purchaseDate={formData.purchaseDate}
          onClose={() => setLinkOpen(false)}
          onPick={(invoice) => {
            setLinkedFactura(invoice)
            setFacturaFile(null)
            setRemoveFactura(false)
            setLinkOpen(false)
          }}
        />
      )}
      {invoiceDialogOpen && item && (
          <SaleInvoiceDialog
            product={item}
            onClose={() => setInvoiceDialogOpen(false)}
            onIssued={(invoice) => {
              setIssuedInvoice(invoice)
              setInvoiceDeleted(false)
              setInvoiceDialogOpen(false)
              if (onSaved) onSaved()
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  )
})
