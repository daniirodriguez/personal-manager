// @ts-nocheck
"use client"

import { useState, useEffect } from "react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { FileText, ExternalLink } from "lucide-react"

export function ItemSheet({ 
  item, 
  open, 
  onOpenChange, 
  onSaved, 
  userRole = 'admin' 
}: { 
  item: any, 
  open: boolean, 
  onOpenChange: (open: boolean) => void, 
  onSaved: () => void, 
  userRole?: string 
}) {
  const [formData, setFormData] = useState({
    name: "",
    category: "",
    sku: "",
    size: "",
    supplier: "",
    purchasePrice: "",
    additionalPrice: "",
    status: "DISPONIBLE",
    isPaid: false
  })

  useEffect(() => {
    if (item) {
      setFormData({
        name: item.name || "",
        category: item.category || "",
        sku: item.sku || "",
        size: item.size || "",
        supplier: item.supplier || "",
        purchasePrice: item.purchasePrice != null ? item.purchasePrice.toString() : "",
        additionalPrice: item.additionalPrice != null ? item.additionalPrice.toString() : "",
        status: item.status || "DISPONIBLE",
        isPaid: !!item.isPaid
      })
    } else {
      setFormData({
        name: "",
        category: "",
        sku: "",
        size: "",
        supplier: "",
        purchasePrice: "",
        additionalPrice: "",
        status: "DISPONIBLE",
        isPaid: false
      })
    }
  }, [item, open])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (userRole === 'guest') return

    const payload = {
      ...formData,
      purchasePrice: parseFloat(formData.purchasePrice) || 0,
      additionalPrice: parseFloat(formData.additionalPrice) || 0,
    }

    const url = item 
      ? `https://personal-erp-backend.onrender.com/products/${item.id}`
      : `https://personal-erp-backend.onrender.com/products`
    
    const method = item ? 'PATCH' : 'POST'

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })

      if (res.ok) {
        onSaved()
        onOpenChange(false)
      } else {
        const err = await res.json()
        alert("Error al guardar: " + JSON.stringify(err.message || err))
      }
    } catch (error) {
      console.error("Error de red:", error)
    }
  }

  const isGuest = userRole === 'guest'

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{item ? (isGuest ? "Detalles del Artículo" : "Editar Artículo") : "Nuevo Artículo"}</SheetTitle>
          <SheetDescription>
            {isGuest ? "Modo consulta (solo lectura)." : "Rellena los datos del producto en el inventario."}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          <div className="space-y-1">
            <Label className="text-xs">Nombre del artículo</Label>
            <Input 
              disabled={isGuest}
              value={formData.name} 
              onChange={(e) => setFormData({...formData, name: e.target.value})} 
              required 
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Categoría</Label>
              <Input 
                disabled={isGuest}
                value={formData.category} 
                onChange={(e) => setFormData({...formData, category: e.target.value})} 
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">SKU</Label>
              <Input 
                disabled={isGuest}
                value={formData.sku} 
                onChange={(e) => setFormData({...formData, sku: e.target.value})} 
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Talla</Label>
              <Input 
                disabled={isGuest}
                value={formData.size} 
                onChange={(e) => setFormData({...formData, size: e.target.value})} 
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Proveedor</Label>
              <Input 
                disabled={isGuest}
                value={formData.supplier} 
                onChange={(e) => setFormData({...formData, supplier: e.target.value})} 
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Precio de Compra (€)</Label>
              <Input 
                type="number"
                step="0.01"
                disabled={isGuest}
                value={formData.purchasePrice} 
                onChange={(e) => setFormData({...formData, purchasePrice: e.target.value})} 
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Costes Adicionales (€)</Label>
              <Input 
                type="number"
                step="0.01"
                disabled={isGuest}
                value={formData.additionalPrice} 
                onChange={(e) => setFormData({...formData, additionalPrice: e.target.value})} 
              />
            </div>
          </div>

          {item && item.facturaUrl && (
            <div className="pt-2">
              <Label className="text-xs block mb-1">Factura adjunta</Label>
              <a 
                href={item.facturaUrl} 
                target="_blank" 
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-xs text-blue-600 hover:underline bg-blue-50 dark:bg-blue-950/30 p-2 rounded-md border border-blue-200 dark:border-blue-900 w-full"
              >
                <FileText className="size-4" />
                <span>Ver documento de factura</span>
                <ExternalLink className="size-3 ml-auto" />
              </a>
            </div>
          )}

          {item && item.sellPrice != null && (
            <div className="p-3 bg-muted/50 rounded-lg space-y-1 border border-border">
              <div className="text-xs font-semibold text-muted-foreground">Datos de Venta</div>
              <div className="flex justify-between text-sm">
                <span>Precio de venta:</span>
                <span className="font-bold text-emerald-600">{item.sellPrice} €</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>Plataforma:</span>
                <span>{item.sellPlatform || '—'}</span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {isGuest ? "Cerrar" : "Cancelar"}
            </Button>
            {!isGuest && (
              <Button type="submit">
                Guardar cambios
              </Button>
            )}
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}