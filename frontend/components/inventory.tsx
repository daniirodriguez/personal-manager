// @ts-nocheck
"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { gsap } from "gsap"
import { prefersReducedMotion } from "@/lib/motion"
import { useUserRole } from "@/components/auth-guard"
import { LoadError } from "@/components/load-error"
import { apiFetch, describeApiError, describeFetchFailure, fetchProductList } from "@/lib/api"
import { todayInMadrid } from "@/lib/dates"
import { invoiceViewUrl } from "@/lib/invoices"
import { purchaseInvoiceStatus } from "@/lib/fiscal"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { StatusBadge } from "@/components/status-badge"
import { ItemSheet } from "@/components/item-sheet"
import { ItemStatus } from "@/lib/data"
import {
  Search,
  Plus,
  Filter,
  Banknote,
  PackageCheck,
  Trash2,
  RefreshCcw,
  CheckCircle2,
  CircleDollarSign,
  Upload,
  FileText, 
  FileWarning,
  X
} from "lucide-react"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

// IMPORTAMOS EL SHEET PARA EL PANEL DE FILTROS
import { 
  Sheet, 
  SheetContent, 
  SheetHeader, 
  SheetTitle, 
  SheetDescription 
} from "@/components/ui/sheet"
import { notify, confirmAction } from "@/components/feedback"

function fmt(n: number | null) {
  if (n == null) return "—"
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n)
}

const ALL_STATUSES: ItemStatus[] = ["DISPONIBLE", "RESERVA", "ENVIO", "PENDIENTE", "VENDIDO", "DEVOLUCION"]

export function Inventory() {
  const userRole = useUserRole()
  const [products, setProducts] = useState<any[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  
  // ESTADOS PARA LOS FILTROS
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [selectedStatuses, setSelectedStatuses] = useState<ItemStatus[]>(ALL_STATUSES.filter(s => s !== "VENDIDO"))
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [saleDateFrom, setSaleDateFrom] = useState("")
  const [saleDateTo, setSaleDateTo] = useState("")
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>([])

  const [selectedItem, setSelectedItem] = useState<any | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  const [sellModalOpen, setSellModalOpen] = useState(false)
  const [itemToSell, setItemToSell] = useState<any | null>(null)
  const emptySellForm = () => ({
    price: "",
    paymentMethod: "PLATAFORMA",
    platform: "",
    date: todayInMadrid(),
    fiscalRegime: "",
    exportDestination: "",
    shipping: "",
  })
  const [sellForm, setSellForm] = useState(emptySellForm)
  
  const [enviadoModalOpen, setEnviadoModalOpen] = useState(false)
  const [itemToEnviado, setItemToEnviado] = useState<any | null>(null)
  
  const [cobradoModalOpen, setCobradoModalOpen] = useState(false)
  const [itemToCobrado, setItemToCobrado] = useState<any | null>(null)
  
  const [importModalOpen, setImportModalOpen] = useState(false)
  const importTypeRef = useRef<'DISPONIBLE' | 'VENDIDO'>('DISPONIBLE')
  
  const [invoicePreview, setInvoicePreview] = useState<string | null>(null)

  // Avisa cuando el servidor rechaza una operación o no se puede contactar con él.
  const notifyFailure = async (action: string, res?: Response) => {
    let reason = res ? describeApiError(res.status) : describeFetchFailure(null)
    // 400/409 traen el motivo concreto (por ejemplo, una venta con factura emitida).
    if (res && (res.status === 400 || res.status === 409)) {
      try {
        const body = (await res.json()) as { message?: string | string[] }
        if (body.message) reason = Array.isArray(body.message) ? body.message.join(" ") : body.message
      } catch {
        // sin cuerpo JSON
      }
    }
    notify(`No se ha podido ${action}.\n${reason}`, "error")
  }

  const openInvoicePreview = async (stored: string) => {
    try {
      setInvoicePreview(await invoiceViewUrl(stored))
    } catch (err) {
      notify(err instanceof Error ? err.message : "No se ha podido abrir la factura.", "error")
    }
  }

  const fetchProducts = () => {
    fetchProductList()
      .then((data) => {
        setProducts(data)
        setLoadError(null)
      })
      .catch((err) => {
        console.error("Error al cargar datos:", err)
        setLoadError(describeFetchFailure(err))
        setProducts([])
      })
  }

  useEffect(() => {
    fetchProducts()
  }, [])

  // Las filas entran escalonadas solo la primera vez que llegan los datos;
  // filtrar, ordenar o editar no vuelve a animarlas.
  const tableWrapRef = useRef<HTMLDivElement>(null)
  const rowsAnimated = useRef(false)
  useEffect(() => {
    if (rowsAnimated.current || !products.length || !tableWrapRef.current) return
    rowsAnimated.current = true
    if (prefersReducedMotion()) return
    const rows = Array.from(tableWrapRef.current.querySelectorAll("tbody tr")).slice(0, 18)
    gsap.from(rows, { opacity: 0, y: 10, duration: 0.45, stagger: 0.03, ease: "power3.out", clearProps: "transform,opacity" })
  }, [products])

  // Desde la búsqueda rápida: /erp-negocio/inventario?abrir=<id> abre la ficha de ese producto.
  const router = useRouter()
  const openParam = useSearchParams().get("abrir")
  const [handledOpen, setHandledOpen] = useState<string | null>(null)
  if (openParam && openParam !== handledOpen && products.length) {
    setHandledOpen(openParam)
    const target = products.find((p) => String(p.id) === openParam)
    if (target) {
      setSelectedItem(target)
      setSheetOpen(true)
    }
  }
  useEffect(() => {
    if (openParam && handledOpen === openParam) router.replace("/erp-negocio/inventario", { scroll: false })
  }, [openParam, handledOpen, router])

  // EXTRACCIÓN DINÁMICA DE PLATAFORMAS (Lee las que existen en la BD)
  const availablePlatforms = useMemo(() => {
    const platforms = products.map(p => p.sellPlatform).filter(Boolean)
    return Array.from(new Set(platforms)).sort()
  }, [products])

  const toggleStatus = (s: ItemStatus) => {
    setSelectedStatuses((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    )
  }

  const togglePlatform = (p: string) => {
    setSelectedPlatforms((prev) =>
      prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]
    )
  }

  const resetFilters = () => {
    setSelectedStatuses(ALL_STATUSES.filter(s => s !== "VENDIDO"))
    setDateFrom("")
    setDateTo("")
    setSaleDateFrom("")
    setSaleDateTo("")
    setSelectedPlatforms([])
  }

  // CÁLCULO DE FILTROS ACTIVOS (Para el botoncito rojo)
  let activeFilterCount = 0
  if (selectedStatuses.length !== ALL_STATUSES.length) activeFilterCount++
  if (selectedPlatforms.length > 0) activeFilterCount++
  if (dateFrom || dateTo) activeFilterCount++
  if (saleDateFrom || saleDateTo) activeFilterCount++

  // EL CEREBRO DEL FILTRADO (Combinando todo)
  const filtered = useMemo(() => {
    const sorted = [...products].sort((a, b) => {
      const timeA = a.purchaseDate ? new Date(a.purchaseDate).getTime() : 0
      const timeB = b.purchaseDate ? new Date(b.purchaseDate).getTime() : 0
      return timeA - timeB // Más recientes primero
    })

    return sorted.filter((item) => {
      // 1. Buscador de texto
      const q = search.toLowerCase()
      const matchSearch = !q || item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q) || item.supplier?.toLowerCase().includes(q)
      
      // 2. Estado
      const matchStatus = selectedStatuses.includes(item.status)
      
      // 3. Plataforma
      const matchPlatform = selectedPlatforms.length === 0 || (item.sellPlatform && selectedPlatforms.includes(item.sellPlatform))
      
      // 4. Fechas de Compra
      const pDate = item.purchaseDate ? item.purchaseDate.split('T')[0] : ''
      const matchPDateFrom = !dateFrom || (pDate && pDate >= dateFrom)
      const matchPDateTo = !dateTo || (pDate && pDate <= dateTo)
      
      // 5. Fechas de Venta
      const sDate = item.sellDate ? item.sellDate.split('T')[0] : ''
      const matchSDateFrom = !saleDateFrom || (sDate && sDate >= saleDateFrom)
      const matchSDateTo = !saleDateTo || (sDate && sDate <= saleDateTo)

      return matchSearch && matchStatus && matchPlatform && matchPDateFrom && matchPDateTo && matchSDateFrom && matchSDateTo
    })
  }, [products, search, selectedStatuses, dateFrom, dateTo, saleDateFrom, saleDateTo, selectedPlatforms])

  const handleExportWTS = () => {
    // Exporta los productos que estén DISPONIBLE justo al pulsar el botón, ordenados por
    // categoría: zapatillas, ropa, TCG y random; cualquier otra, al final. Las entradas
    // (Tickets) no se incluyen: se venden por su lado.
    // Dentro de cada categoría se mantiene el orden del inventario.
    const CATEGORY_ORDER = ["zapatillas", "ropa", "tcg", "random"]
    const rank = (category: unknown) => {
      const i = CATEGORY_ORDER.indexOf(String(category ?? "").trim().toLowerCase())
      return i === -1 ? CATEGORY_ORDER.length : i
    }
    const availableProducts = products
      .filter((product) => product.status === "DISPONIBLE")
      .filter((product) => String(product.category ?? "").trim().toLowerCase() !== "tickets")
      .map((product, index) => ({ product, index }))
      .sort((a, b) => rank(a.product.category) - rank(b.product.category) || a.index - b.index)
      .map(({ product }) => product)
    const rows = [
      "WTS",
      ...availableProducts.map((product) => [
        String(product.sku ?? ""),
        String(product.name ?? ""),
        String(product.size ?? ""),
      ].join(",")),
    ]

    const csv = rows.join("\r\n")
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `WTS-${todayInMadrid()}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (userRole !== 'admin') return
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = async (event) => {
      const text = event.target?.result
      if (typeof text !== 'string') return

      const separator = text.includes(';') ? ';' : ','
      const rows = text.split('\n').map(r => r.trim()).filter(r => r)
      rows.shift() 

      let success = 0
      let errors = 0
      const type = importTypeRef.current 

      for (const row of rows) {
        const cols = row.split(separator)
        if (cols.length < 9) continue

        const parseDate = (dStr: string) => {
          let parsed = new Date().toISOString()
          try {
            if (dStr) {
              let d = dStr.trim()
              if (d.includes('/')) {
                const parts = d.split('/')
                if (parts[0].length <= 2) d = `${parts[2]}-${parts[1]}-${parts[0]}`
              }
              parsed = new Date(d).toISOString()
            }
          } catch (e) {}
          return parsed
        }

        let bodyData: any = {}

        if (type === 'DISPONIBLE') {
          let rawStatus = cols[4]?.trim().toUpperCase() || 'DISPONIBLE'
          if (rawStatus.startsWith('VENDID')) rawStatus = 'VENDIDO'
          else if (rawStatus.startsWith('ENV') || rawStatus.startsWith('ENVIAD')) rawStatus = 'ENVIO'
          else if (rawStatus.startsWith('RES')) rawStatus = 'RESERVA'
          else if (rawStatus.startsWith('PEN')) rawStatus = 'PENDIENTE'
          else rawStatus = 'DISPONIBLE'

          bodyData = {
            name: cols[0]?.trim(),
            category: cols[1]?.trim(),
            sku: cols[2]?.trim(),
            size: cols[3]?.trim(),
            status: rawStatus,
            purchaseDate: parseDate(cols[5]),
            supplier: cols[6]?.trim(),
            purchasePrice: parseFloat(cols[7]?.replace(',', '.')) || 0,
            additionalPrice: parseFloat(cols[8]?.replace(',', '.')) || 0,
            isPaid: cols[9]?.trim().toUpperCase() === 'SI',
            isCollected: false,
            location: "CASA",
            sellPrice: null,
            sellPlatform: null,
            sellDate: null
          }
        } 
        else {
          bodyData = {
            name: cols[0]?.trim(),
            category: cols[1]?.trim(),
            sku: cols[2]?.trim(),
            size: cols[3]?.trim(),
            status: 'VENDIDO', 
            purchaseDate: parseDate(cols[4]),
            supplier: cols[5]?.trim(),
            purchasePrice: parseFloat(cols[6]?.replace(',', '.')) || 0,
            additionalPrice: parseFloat(cols[7]?.replace(',', '.')) || 0,
            isPaid: true, 
            isCollected: true,
            location: "CASA",
            sellPrice: parseFloat(cols[8]?.replace(',', '.')) || 0, 
            sellPlatform: cols[9]?.trim() || "Desconocida", 
            sellDate: parseDate(cols[10]) 
          }
        }

        try {
          const res = await apiFetch("/products", {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyData)
          })
          if (res.ok) success++
          else errors++
        } catch (err) {
          errors++
        }
      }

      notify(`Importación completada:\n✅ ${success} añadidos\n❌ ${errors} errores`, "info")
      fetchProducts()
    }
    
    reader.readAsText(file)
    e.target.value = '' 
  }

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (userRole !== 'admin') return
    if (!(await confirmAction({ title: "Borrar artículo", message: "¿Seguro que quieres borrar este artículo definitivamente?", confirmLabel: "Borrar", destructive: true }))) return
    try {
      const res = await apiFetch(`/products/${id}`, { method: 'DELETE' })
      if (res.ok) fetchProducts()
      else notifyFailure("borrar el artículo", res)
    } catch (err) {
      console.error("Error al borrar:", err)
      notifyFailure("borrar el artículo")
    }
  }

  // Al recibir el reembolso, la devolución se cierra borrando el artículo.
  const handleRefundReceived = async (item: any, e: React.MouseEvent) => {
    e.stopPropagation()
    if (userRole !== 'admin') return
    const amount = fmt(item.purchasePrice)
    if (!(await confirmAction({ title: "Reembolso recibido", message: `¿Has recibido el reembolso de ${amount} por «${item.name}»?\n\nEl artículo se borrará definitivamente del inventario.`, confirmLabel: "Sí, cerrar devolución", destructive: true }))) return
    try {
      const res = await apiFetch(`/products/${item.id}`, { method: 'DELETE' })
      if (res.ok) fetchProducts()
      else notifyFailure("cerrar la devolución", res)
    } catch (err) {
      console.error("Error al cerrar la devolución:", err)
      notifyFailure("cerrar la devolución")
    }
  }

  const handleOpenSellModal = (item: any, e: React.MouseEvent) => {
    e.stopPropagation()
    if (userRole !== 'admin') return
    setItemToSell(item)
    setSellForm(emptySellForm())
    setSellModalOpen(true)
  }

  const handleConfirmSell = async (e: React.FormEvent) => {
    e.preventDefault()
    if (userRole !== 'admin') return
    if (!itemToSell || !sellForm.price) return
    const isCash = sellForm.paymentMethod === "EFECTIVO"
    try {
      const res = await apiFetch(`/products/${itemToSell.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'ENVIO',
          sellPrice: parseFloat(sellForm.price),
          sellPlatform: isCash ? "Efectivo" : sellForm.platform,
          sellDate: new Date(sellForm.date).toISOString(),
          isCollected: false,
          // Mismo criterio que la ficha: el efectivo no lleva régimen de venta.
          fiscalRegime: isCash ? null : sellForm.fiscalRegime || null,
          exportDestination:
            !isCash && sellForm.fiscalRegime === "EXPORTACION" ? sellForm.exportDestination || null : null,
          outboundShippingCost: sellForm.shipping !== "" ? Number(sellForm.shipping) : null,
        })
      })
      if (res.ok) {
        setSellModalOpen(false)
        fetchProducts()
      } else notifyFailure("registrar la venta", res)
    } catch (err) {
      console.error("Error al vender:", err)
      notifyFailure("registrar la venta")
    }
  }

  const handleOpenEnviadoModal = (item: any, e: React.MouseEvent) => {
    e.stopPropagation()
    if (userRole !== 'admin') return
    setItemToEnviado(item)
    setEnviadoModalOpen(true)
  }

  const handleConfirmEnviado = async () => {
    if (userRole !== 'admin') return
    if (!itemToEnviado) return
    try {
      const res = await apiFetch(`/products/${itemToEnviado.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PENDIENTE' })
      })
      if (res.ok) {
        setEnviadoModalOpen(false)
        fetchProducts()
      } else notifyFailure("marcar el envío", res)
    } catch (err) {
      console.error("Error al enviar:", err)
      notifyFailure("marcar el envío")
    }
  }

  const handleOpenCobradoModal = (item: any, e: React.MouseEvent) => {
    e.stopPropagation()
    if (userRole !== 'admin') return
    setItemToCobrado(item)
    setCobradoModalOpen(true)
  }

  const handleConfirmCobrado = async () => {
    if (userRole !== 'admin') return
    if (!itemToCobrado) return
    try {
      const res = await apiFetch(`/products/${itemToCobrado.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'VENDIDO', isCollected: true })
      })
      if (res.ok) {
        setCobradoModalOpen(false)
        fetchProducts()
      } else notifyFailure("marcar el cobro", res)
    } catch (err) {
      console.error("Error al cobrar:", err)
      notifyFailure("marcar el cobro")
    }
  }

  const handleUndoSell = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (userRole !== 'admin') return
    if (!(await confirmAction({ title: "Deshacer venta", message: "El artículo vuelve al stock y se borran los datos de la venta.", confirmLabel: "Deshacer" }))) return
    try {
      const res = await apiFetch(`/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'DISPONIBLE',
          sellPrice: null,
          sellPlatform: null,
          sellDate: null,
          accrualDate: null,
          fiscalRegime: null,
          exportDestination: null,
          salePayout: null,
          outboundShippingCost: null,
          isCollected: false,
        })
      })
      if (res.ok) fetchProducts()
      else notifyFailure("deshacer la venta", res)
    } catch (err) {
      console.error("Error al deshacer:", err)
      notifyFailure("deshacer la venta")
    }
  }

  const actualizarEstadoPago = async (id: string, isPaid: boolean) => {
    if (userRole !== 'admin') return
    try {
      const response = await apiFetch(`/products/${id}`, {
        method: 'PATCH', 
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPaid }),
      });
      if (response.ok) {
        setProducts((prev) => prev.map((p) => p.id === id ? { ...p, isPaid } : p));
      } else notifyFailure("actualizar el pago", response)
    } catch (error) {
      console.error("Error de red al actualizar el pago:", error);
      notifyFailure("actualizar el pago")
    }
  };

  const actualizarEstadoCobro = async (id: string, isCollected: boolean) => {
    if (userRole !== 'admin') return
    try {
      const response = await apiFetch(`/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isCollected }),
      })
      if (response.ok) {
        setProducts((prev) => prev.map((p) => p.id === id ? { ...p, isCollected } : p))
      } else notifyFailure("actualizar el cobro", response)
    } catch (error) {
      console.error("Error de red al actualizar el cobro:", error)
      notifyFailure("actualizar el cobro")
    }
  }

  const handleRowClick = (item: any) => {
    setSelectedItem(item)
    setSheetOpen(true)
  }

  return (
    <TooltipProvider>
      <div className="flex w-full min-w-0 max-w-full flex-col gap-4 relative min-h-screen pb-12">
        {loadError && <LoadError message={loadError} onRetry={fetchProducts} />}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-foreground">Inventario</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {filtered.length} artículos encontrados
            </p>
          </div>
        </div>

        {/* TOOLBAR REORGANIZADA DE IZQUIERDA A DERECHA */}
        <div className="flex flex-wrap items-center gap-2">
          
          {/* 1. Botón de Filtros */}
          <Button 
            variant="outline" 
            onClick={() => setFilterSheetOpen(true)}
            className="h-9 gap-2 text-sm font-medium relative"
          >
            <Filter className="size-3.5" />
            Filtros
            {activeFilterCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-foreground text-background text-[10px] font-bold">
                {activeFilterCount}
              </span>
            )}
          </Button>

          {/* 2. Buscador Central */}
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              placeholder="Buscar por nombre, SKU, proveedor…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="glass pl-9 h-9 rounded-full text-sm"
            />
          </div>

          <Button
            size="sm"
            variant="outline"
            className="h-9 gap-2 text-sm"
            onClick={handleExportWTS}
            title="Descargar CSV con los productos disponibles"
          >
            Lista WTS
          </Button>

          {/* Espacio en blanco flexible */}
          <div className="flex-1"></div>

          {/* 3 y 4. Botones de Acción Admin (Derecha del todo) */}
          <div className="flex items-center gap-2">
            <input type="file" accept=".csv" id="csv-upload" className="hidden" onChange={handleFileUpload} />
            {userRole === 'admin' && (
              <>
                <Button size="sm" variant="outline" className="h-9 gap-2 text-sm" onClick={() => setImportModalOpen(true)}>
                  <Upload className="size-3.5" />
                  Importar CSV
                </Button>
                <Button size="sm" className="h-9 gap-2 text-sm" onClick={() => { setSelectedItem(null); setSheetOpen(true); }}>
                  <Plus className="size-3.5" />
                  Añadir Artículo
                </Button>
              </>
            )}
          </div>
        </div>

        {/* TABLA PRINCIPAL */}
        <div ref={tableWrapRef} className="glass w-full min-w-0 max-w-full rounded-[20px] overflow-hidden">
            <Table className="min-w-[1400px]"> 
              <TableHeader>
                <TableRow className="bg-white/[0.02] hover:bg-white/[0.02]">
                  <TableHead className="text-xs uppercase text-muted-foreground w-64">Artículo</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground">Cat.</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground">SKU</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground">Talla</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground">Estado</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground">Pagado</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground">Cobrado</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground text-right">Coste</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground text-right">Venta</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground text-right">Benef.</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground text-right">ROI</TableHead>
                  <TableHead className="text-xs uppercase text-muted-foreground text-center w-48 min-w-48">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow><TableCell colSpan={12} className="text-center py-12 text-muted-foreground text-sm">No se encontraron artículos con estos filtros.</TableCell></TableRow>
                ) : (
                  filtered.map((item) => {
                    const totalCost = (item.purchasePrice || 0) + (item.additionalPrice || 0)
                    const hasSold = item.sellPrice != null
                    const isSaleInProgress = item.status === 'ENVIO' || item.status === 'PENDIENTE' || item.status === 'VENDIDO'
                    const isCollected = item.status === 'VENDIDO' || item.isCollected === true
                    const profit = hasSold ? item.sellPrice - totalCost : null
                    const roi = hasSold && totalCost > 0 ? (profit! / totalCost) * 100 : null

                    return (
                      <TableRow key={item.id} className="cursor-pointer hover:bg-muted/40 transition-colors" onClick={() => handleRowClick(item)}>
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
                          {userRole === 'admin' ? (
                            <Tooltip>
                              <TooltipTrigger
                                onClick={(e) => {
                                  e.stopPropagation()
                                  actualizarEstadoPago(item.id, !item.isPaid)
                                }}
                                className={item.isPaid
                                  ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-500 hover:bg-emerald-500/20"
                                  : "inline-flex items-center gap-1.5 rounded-full border border-destructive/20 bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive hover:bg-destructive/20"}
                              >
                                {item.isPaid ? <CheckCircle2 className="size-3.5" /> : <CircleDollarSign className="size-3.5" />}
                                {item.isPaid ? "Sí" : "No"}
                              </TooltipTrigger>
                              <TooltipContent side="top" className="text-xs">
                                {item.isPaid ? "Marcar como no pagado" : "Marcar como pagado"}
                              </TooltipContent>
                            </Tooltip>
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
                          {item.status === 'DEVOLUCION' && userRole === 'admin' ? (
                            <Tooltip>
                              <TooltipTrigger
                                onClick={(e) => handleRefundReceived(item, e)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-500 hover:bg-amber-500/20"
                              >
                                <CircleDollarSign className="size-3.5" />
                                Pendiente
                              </TooltipTrigger>
                              <TooltipContent side="top" className="text-xs">
                                Reembolso recibido: borra el artículo
                              </TooltipContent>
                            </Tooltip>
                          ) : !isSaleInProgress ? (
                            <span className="text-muted-foreground">—</span>
                          ) : userRole === 'admin' && item.status !== 'VENDIDO' ? (
                            <Tooltip>
                              <TooltipTrigger
                                onClick={(e) => {
                                  e.stopPropagation()
                                  actualizarEstadoCobro(item.id, !isCollected)
                                }}
                                className={isCollected
                                  ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-500 hover:bg-emerald-500/20"
                                  : "inline-flex items-center gap-1.5 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-500 hover:bg-amber-500/20"}
                              >
                                {isCollected ? <CheckCircle2 className="size-3.5" /> : <CircleDollarSign className="size-3.5" />}
                                {isCollected ? "Sí" : "No"}
                              </TooltipTrigger>
                              <TooltipContent side="top" className="text-xs">
                                {isCollected ? "Marcar como no cobrado" : "Marcar como cobrado"}
                              </TooltipContent>
                            </Tooltip>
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
                            {userRole === 'admin' && (
                              <>
                                {(item.status === 'DISPONIBLE' || item.status === 'RESERVA') && (
                                  <Tooltip><TooltipTrigger onClick={(e) => handleOpenSellModal(item, e)} className="inline-flex items-center justify-center size-7 rounded-md text-emerald-600 hover:bg-emerald-50"><Banknote className="size-3.5" /></TooltipTrigger><TooltipContent side="top" className="text-xs">Vender</TooltipContent></Tooltip>
                                )}
                                {item.status === 'ENVIO' && (
                                  <Tooltip><TooltipTrigger onClick={(e) => handleOpenEnviadoModal(item, e)} className="inline-flex items-center justify-center size-7 rounded-md text-amber-600 hover:bg-amber-50"><PackageCheck className="size-3.5" /></TooltipTrigger><TooltipContent side="top" className="text-xs">Marcar enviado</TooltipContent></Tooltip>
                                )}
                                {item.status === 'PENDIENTE' && isCollected && (
                                  <Tooltip><TooltipTrigger onClick={(e) => handleOpenCobradoModal(item, e)} className="inline-flex items-center justify-center size-7 rounded-md text-cyan-600 hover:bg-cyan-50"><CheckCircle2 className="size-3.5" /></TooltipTrigger><TooltipContent side="top" className="text-xs">Cerrar venta</TooltipContent></Tooltip>
                                )}
                                {(item.status === 'VENDIDO' || item.status === 'PENDIENTE' || item.status === 'ENVIO') && (
                                  <Tooltip><TooltipTrigger onClick={(e) => handleUndoSell(item.id, e)} className="inline-flex items-center justify-center size-7 rounded-md text-muted-foreground hover:bg-muted"><RefreshCcw className="size-3.5" /></TooltipTrigger><TooltipContent side="top" className="text-xs">Deshacer venta</TooltipContent></Tooltip>
                                )}
                              </>
                            )}

                            {(() => {
                              const invoice = purchaseInvoiceStatus(item)
                              if (invoice !== "missing" && invoice !== "no-regime") return null
                              return (
                                <Tooltip>
                                  <TooltipTrigger className="inline-flex items-center justify-center size-7 rounded-md text-red-500 hover:bg-red-500/10">
                                    <FileWarning className="size-3.5" />
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="text-xs">
                                    {invoice === "missing" ? "Falta la factura de compra" : "Falta el régimen de compra"}
                                  </TooltipContent>
                                </Tooltip>
                              )
                            })()}

                            {item.facturaUrl && (
                              <Tooltip><TooltipTrigger onClick={(e) => { e.stopPropagation(); openInvoicePreview(item.facturaUrl) }} className="inline-flex items-center justify-center size-7 rounded-md text-blue-600 hover:bg-blue-50"><FileText className="size-3.5" /></TooltipTrigger><TooltipContent side="top" className="text-xs">Ver factura</TooltipContent></Tooltip>
                            )}

                            {userRole === 'admin' && (
                              <Tooltip><TooltipTrigger onClick={(e) => handleDelete(item.id, e)} className="inline-flex items-center justify-center size-7 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-50"><Trash2 className="size-3.5" /></TooltipTrigger><TooltipContent side="top" className="text-xs">Eliminar</TooltipContent></Tooltip>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
        </div>

        <ItemSheet item={selectedItem} open={sheetOpen} onOpenChange={setSheetOpen} onSaved={fetchProducts} userRole={userRole} />

        {/* PANEL LATERAL DE FILTROS AVANZADOS */}
        <Sheet open={filterSheetOpen} onOpenChange={setFilterSheetOpen}>
          <SheetContent side="left" className="w-full sm:max-w-sm overflow-y-auto bg-popover border-r border-[var(--rim)] text-card-foreground p-6">
            <SheetHeader className="mb-6">
              <SheetTitle className="text-xl font-bold">Filtros Avanzados</SheetTitle>
              <SheetDescription className="text-xs">Refina tu búsqueda por estado, plataforma o fechas.</SheetDescription>
            </SheetHeader>

            <div className="space-y-6">
              
              {/* FILTRO: ESTADO */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Estado del Producto</h3>
                <div className="flex flex-col gap-2">
                  {ALL_STATUSES.map((s) => (
                    <label key={s} className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedStatuses.includes(s)}
                        onChange={() => toggleStatus(s)}
                        className="size-4 rounded border-input accent-foreground cursor-pointer"
                      />
                      {s}
                    </label>
                  ))}
                </div>
              </div>

              {/* FILTRO: PLATAFORMA (Dinámico) */}
              {availablePlatforms.length > 0 && (
                <div className="space-y-3 pt-4 border-t border-border/50">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Plataforma de Venta</h3>
                  <div className="flex flex-col gap-2">
                    {availablePlatforms.map((p) => (
                      <label key={p} className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedPlatforms.includes(p)}
                          onChange={() => togglePlatform(p)}
                          className="size-4 rounded border-input accent-foreground cursor-pointer"
                        />
                        {p}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* FILTRO: FECHAS DE COMPRA */}
              <div className="space-y-3 pt-4 border-t border-border/50">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Fecha de Compra</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-muted-foreground block mb-1">Desde</label>
                    <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] text-muted-foreground block mb-1">Hasta</label>
                    <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-9 text-xs" />
                  </div>
                </div>
              </div>

              {/* FILTRO: FECHAS DE VENTA */}
              <div className="space-y-3 pt-4 border-t border-border/50">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Fecha de Venta</h3>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-muted-foreground block mb-1">Desde</label>
                    <Input type="date" value={saleDateFrom} onChange={(e) => setSaleDateFrom(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div>
                    <label className="text-[10px] text-muted-foreground block mb-1">Hasta</label>
                    <Input type="date" value={saleDateTo} onChange={(e) => setSaleDateTo(e.target.value)} className="h-9 text-xs" />
                  </div>
                </div>
              </div>

            </div>

            <div className="mt-8 pt-4 border-t border-border flex items-center gap-3">
              <Button variant="outline" className="flex-1" onClick={resetFilters}>
                Limpiar Filtros
              </Button>
              <Button className="flex-1" onClick={() => setFilterSheetOpen(false)}>
                Ver Resultados
              </Button>
            </div>
          </SheetContent>
        </Sheet>

        {/* MODALES FLOTANTES */}
        {userRole === 'admin' && sellModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md p-6 rounded-[22px] bg-popover border border-[var(--rim)] shadow-[var(--shadow-pop)] text-card-foreground space-y-4">
              <div className="space-y-1"><h2 className="text-lg font-semibold tracking-tight">Registrar Venta</h2></div>
              <form onSubmit={handleConfirmSell} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">Precio de venta (€)</label>
                    <Input type="number" step="0.01" min="0" value={sellForm.price} onChange={(e) => setSellForm({ ...sellForm, price: e.target.value })} required placeholder="0.00" />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">Fecha de venta</label>
                    <Input type="date" value={sellForm.date} onChange={(e) => setSellForm({ ...sellForm, date: e.target.value })} required />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">Medio de cobro</label>
                    <select
                      value={sellForm.paymentMethod}
                      onChange={(e) => {
                        const paymentMethod = e.target.value
                        setSellForm({
                          ...sellForm,
                          paymentMethod,
                          fiscalRegime: paymentMethod === "EFECTIVO" ? "" : sellForm.fiscalRegime,
                          exportDestination: paymentMethod === "EFECTIVO" ? "" : sellForm.exportDestination,
                        })
                      }}
                      className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground"
                    >
                      <option value="PLATAFORMA">Plataforma / transferencia</option>
                      <option value="EFECTIVO">Efectivo</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground block mb-1">Plataforma</label>
                    {sellForm.paymentMethod === "EFECTIVO" ? (
                      <div className="flex h-10 items-center rounded-md border border-input bg-muted/40 px-3 text-sm text-muted-foreground">Efectivo</div>
                    ) : (
                      <Input placeholder="Vinted, Wallapop..." value={sellForm.platform} onChange={(e) => setSellForm({ ...sellForm, platform: e.target.value })} required />
                    )}
                  </div>
                </div>
                {sellForm.paymentMethod !== "EFECTIVO" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className={sellForm.fiscalRegime === "EXPORTACION" ? "" : "col-span-2"}>
                      <label className="text-xs font-medium text-muted-foreground block mb-1">Régimen fiscal</label>
                      <select
                        value={sellForm.fiscalRegime}
                        onChange={(e) => setSellForm({ ...sellForm, fiscalRegime: e.target.value, exportDestination: e.target.value === "EXPORTACION" ? sellForm.exportDestination : "" })}
                        required
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground"
                      >
                        <option value="">Seleccionar régimen</option>
                        <option value="REBU">REBU</option>
                        <option value="GENERAL_21">Régimen general — 21 %</option>
                        <option value="GENERAL_10">Régimen general — 10 %</option>
                        <option value="INTRACOMUNITARIA">Intracomunitaria</option>
                        <option value="EXPORTACION">Exportación</option>
                        <option value="NO_SUJETA">No sujeta (eventos fuera de España)</option>
                      </select>
                    </div>
                    {sellForm.fiscalRegime === "EXPORTACION" && (
                      <div>
                        <label className="text-xs font-medium text-muted-foreground block mb-1">Destino</label>
                        <select
                          value={sellForm.exportDestination}
                          onChange={(e) => setSellForm({ ...sellForm, exportDestination: e.target.value })}
                          required
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground"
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
                  </div>
                )}
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">Envío pagado por ti (€)</label>
                  <Input type="number" step="0.01" min="0" value={sellForm.shipping} onChange={(e) => setSellForm({ ...sellForm, shipping: e.target.value })} placeholder="Opcional" />
                </div>
                <div className="flex gap-3"><Button type="button" variant="outline" className="flex-1" onClick={() => setSellModalOpen(false)}>Cancelar</Button><Button type="submit" className="flex-1">Confirmar</Button></div>
              </form>
            </div>
          </div>
        )}

        {userRole === 'admin' && enviadoModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm p-6 rounded-[22px] bg-popover border border-[var(--rim)] shadow-[var(--shadow-pop)] space-y-4">
              <div className="space-y-1"><h2 className="text-lg font-semibold">Confirmar Envío</h2></div>
              <div className="flex gap-3"><Button type="button" variant="outline" className="flex-1" onClick={() => setEnviadoModalOpen(false)}>Cancelar</Button><Button type="button" className="flex-1 bg-amber-600 text-white" onClick={handleConfirmEnviado}>Sí, enviado</Button></div>
            </div>
          </div>
        )}

        {userRole === 'admin' && cobradoModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm p-6 rounded-[22px] bg-popover border border-[var(--rim)] shadow-[var(--shadow-pop)] space-y-4">
              <div className="space-y-1"><h2 className="text-lg font-semibold">Cerrar venta</h2><p className="text-sm text-muted-foreground">El cobro ya está confirmado. ¿Quieres cerrar esta venta?</p></div>
              <div className="flex gap-3"><Button type="button" variant="outline" className="flex-1" onClick={() => setCobradoModalOpen(false)}>Cancelar</Button><Button type="button" className="flex-1 bg-cyan-600 text-white" onClick={handleConfirmCobrado}>Sí, cerrar venta</Button></div>
            </div>
          </div>
        )}

        {userRole === 'admin' && importModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm p-6 rounded-[22px] bg-popover border border-[var(--rim)] shadow-[var(--shadow-pop)] space-y-5">
              <div className="space-y-1"><h2 className="text-lg font-semibold">Importar Inventario</h2></div>
              <div className="flex flex-col gap-3">
                <Button onClick={() => { importTypeRef.current = 'DISPONIBLE'; document.getElementById('csv-upload')?.click(); setImportModalOpen(false); }}>Subir Stock</Button>
                <Button onClick={() => { importTypeRef.current = 'VENDIDO'; document.getElementById('csv-upload')?.click(); setImportModalOpen(false); }} className="bg-emerald-600 text-white hover:bg-emerald-700">Subir Histórico (Vendidos)</Button>
                <Button variant="outline" onClick={() => setImportModalOpen(false)}>Cancelar</Button>
              </div>
            </div>
          </div>
        )}

        {invoicePreview && (
          <div className="fixed inset-0 z-[100] flex flex-col bg-black/90 backdrop-blur-sm">
            <div className="flex items-center justify-between p-4 text-white">
              <span className="font-medium text-sm">Visor de Factura</span>
              <Button variant="ghost" size="icon" className="text-white rounded-full hover:bg-white/20" onClick={() => setInvoicePreview(null)}><X className="size-5" /></Button>
            </div>
            <div className="flex-1 w-full max-w-5xl mx-auto p-4 md:p-8 flex items-center justify-center">
              <iframe src={invoicePreview} className="w-full h-full bg-white rounded-lg shadow-2xl" />
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  )
}
