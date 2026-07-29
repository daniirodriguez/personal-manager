"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"

function Field({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {description && <span className="text-xs text-muted-foreground">{description}</span>}
      </div>
      <div className="sm:w-64">{children}</div>
    </div>
  )
}

export function SettingsView() {
  const handleExportCSV = async () => {
    try {
      const res = await fetch('[https://personal-erp-backend.onrender.com](https://personal-erp-backend.onrender.com)/products')
      const data = await res.json()

      if (!data || data.length === 0) {
        alert("El inventario está vacío, no hay nada que exportar.")
        return
      }

      // ORDENAR POR FECHA DE COMPRA (De más reciente a más antiguo)
      data.sort((a: any, b: any) => {
        const dateA = a.purchaseDate ? new Date(a.purchaseDate).getTime() : 0
        const dateB = b.purchaseDate ? new Date(b.purchaseDate).getTime() : 0
        return dateA - dateB
      })

      // 1. Definir las cabeceras (separadas por punto y coma)
      const headers = [
        "Nombre", "Categoria", "SKU", "Talla", "Estado", 
        "FechaCompra", "Proveedor", "PrecioCompra", "GastosExtra", 
        "Pagado", "PrecioVenta", "Plataforma", "FechaVenta"
      ]

      const csvRows = []
      csvRows.push(headers.join(";"))

      // 2. Construir cada fila asegurando que no haya errores con comas o saltos de línea
      data.forEach((p: any) => {
        const row = [
          `"${p.name || ''}"`,
          `"${p.category || ''}"`,
          `"${p.sku || ''}"`,
          `"${p.size || ''}"`,
          `"${p.status || ''}"`,
          p.purchaseDate ? p.purchaseDate.split('T')[0] : '',
          `"${p.supplier || ''}"`,
          p.purchasePrice || 0,
          p.additionalPrice || 0,
          p.isPaid ? 'SI' : 'NO',
          p.sellPrice || '',
          `"${p.sellPlatform || ''}"`,
          p.sellDate ? p.sellDate.split('T')[0] : ''
        ]
        csvRows.push(row.join(";"))
      })

      // 3. Crear el archivo descargable
      const csvContent = csvRows.join("\n")
      const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)

      // 4. Forzar la descarga en el navegador
      const link = document.createElement("a")
      link.href = url
      
      const dateStr = new Date().toISOString().split('T')[0]
      link.setAttribute("download", `inventario_drrsneakers_${dateStr}.csv`)
      
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)

    } catch (error) {
      console.error("Error al exportar:", error)
      alert("Hubo un error al descargar el archivo.")
    }
  }

  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Configuración</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Gestiona las preferencias de tu cuenta y negocio</p>
      </div>

      {/* Business */}
      <Card className="border border-border shadow-none">
        <CardHeader className="px-5 pt-5 pb-3">
          <CardTitle className="text-sm font-semibold text-foreground">Negocio</CardTitle>
          <CardDescription className="text-xs">Información general de tu operación de reventa</CardDescription>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          <div className="divide-y divide-border">
            <Field label="Nombre del negocio" description="Nombre visible en reportes y documentos">
              <Input defaultValue="drrsneakers" className="h-9 text-sm" />
            </Field>
            <Field label="Moneda" description="Moneda para cálculos financieros">
              <Input defaultValue="EUR — Euro (€)" className="h-9 text-sm" readOnly />
            </Field>
            <Field label="Plataformas habituales" description="Plataformas donde vendes habitualmente">
              <Input defaultValue="GOAT, StockX, Vinted, Wallapop" className="h-9 text-sm" />
            </Field>
          </div>
        </CardContent>
      </Card>

      {/* Notifications */}
      <Card className="border border-border shadow-none">
        <CardHeader className="px-5 pt-5 pb-3">
          <CardTitle className="text-sm font-semibold text-foreground">Notificaciones</CardTitle>
          <CardDescription className="text-xs">Configura alertas y recordatorios</CardDescription>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          <div className="divide-y divide-border">
            <Field label="Email de contacto" description="Donde recibirás alertas de pagos pendientes">
              <Input type="email" placeholder="tu@email.com" className="h-9 text-sm" />
            </Field>
            <Field label="Umbral de ROI mínimo" description="Alerta cuando una venta baje de este ROI">
              <Input type="number" defaultValue="20" className="h-9 text-sm" />
            </Field>
          </div>
        </CardContent>
      </Card>

      {/* Danger */}
      <Card className="border border-destructive/30 shadow-none">
        <CardHeader className="px-5 pt-5 pb-3">
          <CardTitle className="text-sm font-semibold text-destructive">Zona de peligro</CardTitle>
          <CardDescription className="text-xs">Acciones irreversibles sobre los datos</CardDescription>
        </CardHeader>
        <CardContent className="px-5 pb-5 flex flex-col gap-3">
          <Separator />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-foreground">Exportar datos</p>
              <p className="text-xs text-muted-foreground">Descarga todo el inventario en CSV</p>
            </div>
            {/* AQUÍ ESTÁ EL EVENTO ONCLICK AÑADIDO */}
            <Button onClick={handleExportCSV} variant="outline" size="sm" className="text-sm">Exportar CSV</Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button size="sm" className="text-sm">Guardar cambios</Button>
      </div>
    </div>
  )
}