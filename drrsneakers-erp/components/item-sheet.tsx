// @ts-nocheck
"use client"

import { useState, useEffect } from "react"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { StatusBadge } from "@/components/status-badge"

export function ItemSheet({ 
  item, 
  open, 
  onOpenChange, 
  onSaved,
  userRole = 'guest' // 👈 Añadido el rol aquí
}: { 
  item: any; 
  open: boolean; 
  onOpenChange: (open: boolean) => void; 
  onSaved?: () => void;
  userRole?: string; // 👈 Tipo añadido aquí
}) {
  const isEditing = !!item?.id
  const isGuest = userRole === 'guest' // 👈 Variable para saber si es invitado

  const [formData, setFormData] = useState({
    name: "",
    category: "",
    sku: "",
    size: "",
    status: "DISPONIBLE",
    purchaseDate: new Date().toISOString().split("T")[0],
    supplier: "",
    purchasePrice: "",
    additionalPrice: "",
    isPaid: true,
    sellPlatform: "",
    sellDate: new Date().toISOString().split("T")[0],
    sellPrice: "",
  })

  useEffect(() => {
    if (item) {
      setFormData({
        name: item.name || "",
        category: item.category || "",
        sku: item.sku || "",
        size: item.size || "",
        status: item.status || "DISPONIBLE",
        purchaseDate: item.purchaseDate ? item.purchaseDate.split("T")[0] : new Date().toISOString().split("T")[0],
        supplier: item.supplier || "",
        purchasePrice: item.basePurchasePrice !== undefined ? String(item.basePurchasePrice) : item.purchasePrice ? String(item.purchasePrice) : "",
        additionalPrice: item.extraCosts !== undefined ? String(item.extraCosts) : item.additionalPrice ? String(item.additionalPrice) : "",
        isPaid: item.isPaid ?? true,
        sellPlatform: item.salePlatform || item.sellPlatform || "",
        sellDate: item.saleDate ? item.saleDate.split("T")[0] : item.sellDate ? item.sellDate.split("T")[0] : new Date().toISOString().split("T")[0],
        sellPrice: item.salePrice !== undefined && item.salePrice !== null ? String(item.salePrice) : item.sellPrice ? String(item.sellPrice) : "",
      })
    } else {
      // Reset para nuevo artículo
      setFormData({
        name: "",
        category: "",
        sku: "",
        size: "",
        status: "DISPONIBLE",
        purchaseDate: new Date().toISOString().split("T")[0],
        supplier: "",
        purchasePrice: "",
        additionalPrice: "",
        isPaid: true,
        sellPlatform: "",
        sellDate: new Date().toISOString().split("T")[0],
        sellPrice: "",
      })
    }
  }, [item, open])

  const [facturaFile, setFacturaFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)

  const showSellFields = formData.status !== "DISPONIBLE" && formData.status !== "RESERVA"

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isGuest) return // 👈 Bloqueo extra por seguridad para el backend

    try {
      const url = isEditing ? `https://personal-erp-backend.onrender.com/products/${item.id}` : "https://personal-erp-backend.onrender.com/products"
      const method = isEditing ? "PATCH" : "POST"

      const bodyData: any = {
        name: formData.name,
        category: formData.category,
        sku: formData.sku,
        size: formData.size,
        status: formData.status,
        purchaseDate: new Date(formData.purchaseDate).toISOString(),
        supplier: formData.supplier,
        purchasePrice: parseFloat(formData.purchasePrice) || 0,
        additionalPrice: formData.additionalPrice ? parseFloat(formData.additionalPrice) : 0,
        isPaid: formData.isPaid,
        location: "CASA",
      }

      if (showSellFields) {
        bodyData.sellPrice = formData.sellPrice ? parseFloat(formData.sellPrice) : null
        bodyData.sellPlatform = formData.sellPlatform || null
        bodyData.sellDate = formData.sellDate ? new Date(formData.sellDate).toISOString() : null
      } else {
        bodyData.sellPrice = null
        bodyData.sellPlatform = null
        bodyData.sellDate = null
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyData),
      })

      if (res.ok) {
        onOpenChange(false)
        if (onSaved) onSaved()
      } else {
        const err = await res.json()
        alert("Error al guardar: " + JSON.stringify(err.message || err))
      }
    } catch (err) {
      console.error("Error de conexión:", err)
      alert("No se pudo conectar con el servidor.")
    }
  }

  // Cálculos en tiempo real para el resumen financiero del panel
  const pPrice = parseFloat(formData.purchasePrice) || 0
  const eCost = parseFloat(formData.additionalPrice) || 0
  const totalCost = pPrice + eCost
  const sPrice = parseFloat(formData.sellPrice) || 0
  const profit = showSellFields && formData.sellPrice ? sPrice - totalCost : null
  const roi = showSellFields && formData.sellPrice && totalCost > 0 ? (profit! / totalCost) * 100 : null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-md overflow-y-auto bg-card border-l border-border text-card-foreground p-6">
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
              ? "Modo lectura. No tienes permisos para editar." 
              : isEditing 
                ? "Detalle y edición del artículo en inventario." 
                : "Rellena los datos para registrar una nueva adquisición."}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* DATOS GENERALES */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Datos Generales</h3>
            
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">Nombre</label>
              <Input
                disabled={isGuest}
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
                placeholder="Ej. Nike Air Jordan 1..."
                className="bg-background text-foreground"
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
                  className="bg-background text-foreground"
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
                  className="bg-background text-foreground"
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
                  className="bg-background text-foreground font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Estado</label>
                <select
                  disabled={isGuest}
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  className="w-h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <option value="DISPONIBLE">DISPONIBLE</option>
                  <option value="RESERVA">RESERVA</option>
                  <option value="ENVIO">ENVÍO</option>
                  <option value="PENDIENTE">PENDIENTE</option>
                  <option value="VENDIDO">VENDIDO</option>
                </select>
              </div>
            </div>
          </div>

          {/* COMPRA */}
          <div className="space-y-3 pt-2 border-t border-border/50">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Compra</h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Fecha de compra</label>
                <Input
                  disabled={isGuest}
                  type="date"
                  value={formData.purchaseDate}
                  onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                  required
                  className="bg-background text-foreground"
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
                  className="bg-background text-foreground"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Precio de compra (€)</label>
                <Input
                  disabled={isGuest}
                  type="number"
                  step="0.01"
                  value={formData.purchasePrice}
                  onChange={(e) => setFormData({ ...formData, purchasePrice: e.target.value })}
                  required
                  placeholder="0.00"
                  className="bg-background text-foreground"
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
                  className="bg-background text-foreground"
                />
              </div>
            </div>

            <div className={`flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50 ${isGuest ? 'opacity-50' : ''}`}>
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
          </div>

          {/* VENTA (Si aplica) */}
          {showSellFields && (
            <div className="space-y-3 pt-2 border-t border-border/50 animate-in fade-in-50 duration-200">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Venta</h3>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">Plataforma</label>
                  <Input
                    disabled={isGuest}
                    value={formData.sellPlatform}
                    onChange={(e) => setFormData({ ...formData, sellPlatform: e.target.value })}
                    required={showSellFields}
                    placeholder="Wallapop, Vinted..."
                    className="bg-background text-foreground"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">Fecha de venta</label>
                  <Input
                    disabled={isGuest}
                    type="date"
                    value={formData.sellDate}
                    onChange={(e) => setFormData({ ...formData, sellDate: e.target.value })}
                    required={showSellFields}
                    className="bg-background text-foreground"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-muted-foreground block mb-1">Precio de venta (€)</label>
                <Input
                  disabled={isGuest}
                  type="number"
                  step="0.01"
                  value={formData.sellPrice}
                  onChange={(e) => setFormData({ ...formData, sellPrice: e.target.value })}
                  required={showSellFields}
                  placeholder="0.00"
                  className="bg-background text-foreground font-bold text-emerald-500"
                />
              </div>

              {/* RESUMEN FINANCIERO EN TIEMPO REAL */}
              <div className="grid grid-cols-3 gap-2 pt-2">
                <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 text-center">
                  <span className="text-[10px] text-muted-foreground block uppercase">Coste total</span>
                  <span className="text-sm font-bold text-foreground">{totalCost.toFixed(2)} €</span>
                </div>
                <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 text-center">
                  <span className="text-[10px] text-muted-foreground block uppercase">Beneficio</span>
                  <span className={`text-sm font-bold ${profit !== null && profit > 0 ? "text-emerald-500" : "text-muted-foreground"}`}>
                    {profit !== null ? `${profit > 0 ? "+" : ""}${profit.toFixed(2)} €` : "—"}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 text-center">
                  <span className="text-[10px] text-muted-foreground block uppercase">ROI</span>
                  <span className={`text-sm font-bold ${roi !== null && roi > 0 ? "text-cyan-500" : "text-muted-foreground"}`}>
                    {roi !== null ? `${roi > 0 ? "+" : ""}${roi.toFixed(1)}%` : "—"}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* BOTONES DE ACCIÓN */}
          <div className="flex items-center gap-3 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              className="flex-1 bg-transparent border-border hover:bg-muted"
              onClick={() => onOpenChange(false)}
            >
              {isGuest ? "Cerrar visor" : "Cancelar"}
            </Button>
            {!isGuest && (
              <Button type="submit" className="flex-1 bg-foreground text-background hover:bg-foreground/90 font-medium">
                Guardar
              </Button>
            )}
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}