// @ts-nocheck
"use client"

import { useState, useEffect } from "react"
import { createClient } from '@supabase/supabase-js'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { FileText, ExternalLink } from "lucide-react"

const supabase = createClient('https://TU-PROYECTO.supabase.co', 'sb_publishable_...')

export function ItemSheet({ item, open, onOpenChange, onSaved }: { item: any, open: boolean, onOpenChange: (open: boolean) => void, onSaved: () => void }) {
  const [userRole, setUserRole] = useState('guest')
  
  const [formData, setFormData] = useState({
    name: "", category: "", sku: "", size: "", supplier: "", purchasePrice: "", additionalPrice: "", status: "DISPONIBLE"
  })

  // Cada vez que se abre la ventana, comprueba directamente a Supabase quién eres
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user?.app_metadata?.role) {
        setUserRole(data.session.user.app_metadata.role)
      }
    })
  }, [open])

  useEffect(() => {
    if (item) {
      setFormData({
        name: item.name || "", category: item.category || "", sku: item.sku || "", size: item.size || "", supplier: item.supplier || "", 
        purchasePrice: item.purchasePrice != null ? item.purchasePrice.toString() : "", 
        additionalPrice: item.additionalPrice != null ? item.additionalPrice.toString() : "", 
        status: item.status || "DISPONIBLE"
      })
    } else {
      setFormData({ name: "", category: "", sku: "", size: "", supplier: "", purchasePrice: "", additionalPrice: "", status: "DISPONIBLE" })
    }
  }, [item, open])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (userRole === 'guest') return

    const payload = { ...formData, purchasePrice: parseFloat(formData.purchasePrice) || 0, additionalPrice: parseFloat(formData.additionalPrice) || 0 }
    const url = item ? `https://personal-erp-backend.onrender.com/products/${item.id}` : `https://personal-erp-backend.onrender.com/products`
    const method = item ? 'PATCH' : 'POST'

    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      if (res.ok) { onSaved(); onOpenChange(false) }
    } catch (error) { console.error("Error al guardar", error) }
  }

  const isGuest = userRole === 'guest'

  // Función auxiliar: Si es invitado renderiza texto plano, si es admin renderiza el Input
  const renderField = (value: string, onChange: (val: string) => void, type = "text") => {
    if (isGuest) {
      return <div className="flex w-full items-center min-h-9 rounded-md border border-input bg-muted/60 px-3 py-1 text-sm text-muted-foreground shadow-inner">{value || '—'}</div>
    }
    return <Input type={type} step={type === "number" ? "0.01" : undefined} value={value} onChange={(e) => onChange(e.target.value)} required={type === "text"} />
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{item ? (isGuest ? "Detalles del Artículo (Solo Lectura)" : "Editar Artículo") : "Nuevo Artículo"}</SheetTitle>
          <SheetDescription>
            {isGuest ? "No tienes permisos para modificar estos datos." : "Rellena los datos del producto en el inventario."}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Nombre del artículo</Label>
            {renderField(formData.name, (v) => setFormData({...formData, name: v}))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Categoría</Label>
              {renderField(formData.category, (v) => setFormData({...formData, category: v}))}
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">SKU</Label>
              {renderField(formData.sku, (v) => setFormData({...formData, sku: v}))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Talla</Label>
              {renderField(formData.size, (v) => setFormData({...formData, size: v}))}
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Proveedor</Label>
              {renderField(formData.supplier, (v) => setFormData({...formData, supplier: v}))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Precio de Compra (€)</Label>
              {renderField(formData.purchasePrice, (v) => setFormData({...formData, purchasePrice: v}), "number")}
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Costes Adicionales (€)</Label>
              {renderField(formData.additionalPrice, (v) => setFormData({...formData, additionalPrice: v}), "number")}
            </div>
          </div>

          {item && item.facturaUrl && (
            <div className="pt-2">
              <Label className="text-xs font-semibold block mb-1">Factura adjunta</Label>
              <a href={item.facturaUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-xs text-blue-600 hover:underline bg-blue-50 dark:bg-blue-950/30 p-2 rounded-md border border-blue-200 dark:border-blue-900 w-full">
                <FileText className="size-4" /> <span>Ver documento de factura</span> <ExternalLink className="size-3 ml-auto" />
              </a>
            </div>
          )}

          {item && item.sellPrice != null && (
            <div className="p-3 bg-muted/50 rounded-lg space-y-1 border border-border">
              <div className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Datos de Venta</div>
              <div className="flex justify-between text-sm"><span>Precio de venta:</span><span className="font-bold text-emerald-600">{item.sellPrice} €</span></div>
              <div className="flex justify-between text-sm"><span>Plataforma:</span><span className="font-medium">{item.sellPlatform || '—'}</span></div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {isGuest ? "Cerrar visor" : "Cancelar"}
            </Button>
            {!isGuest && (
              <Button type="submit">Guardar cambios</Button>
            )}
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}