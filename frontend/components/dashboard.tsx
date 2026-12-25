// @ts-nocheck
"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { format, subDays } from "date-fns"
import { es } from "date-fns/locale"
import { DateRange } from "react-day-picker"
import { Calculator, Calendar as CalendarIcon, TrendingDown, ReceiptText, AlertTriangle, Download, FileText } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { LoadError } from "@/components/load-error"
import { describeFetchFailure, fetchProductList, PRODUCTS_KEY } from "@/lib/api"
import { peek, sameData } from "@/lib/memory-cache"
// Hemos quitado ChartTooltip y ChartTooltipContent de aquí porque ya no hacen falta
import { ChartConfig, ChartContainer } from "@/components/ui/chart" 
import { Badge } from "@/components/ui/badge"
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, XAxis, YAxis } from "recharts"
import { Wallet, ArrowUpCircle, ArrowDownCircle, TrendingUp, Percent, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { calculateGrossProfit, calculateSaleTax } from "@/lib/sale-tax"
import { calculatePurchaseTax } from "@/lib/purchase-tax"
import { BUSINESS_START_DATE, isPersonalSale, quarterRange, purchaseInvoiceStatus, saleAccrualDate } from "@/lib/fiscal"
import { downloadQuarterlyExport } from "@/lib/quarterly-export"
import { downloadGestorZip } from "@/lib/gestor-export"
import { InvoiceBatchDialog, pendingInvoiceSales } from "@/components/invoice-batch-dialog"
import { useUserRole } from "@/components/auth-guard"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { CountUp } from "@/components/count-up"
import { Dac7Panel } from "@/components/dac7-panel"
import { notify } from "@/components/feedback"

const EUROS = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 })
function fmt(n: number) {
  return EUROS.format(n)
}


const barChartConfig = {
  profit: { label: "Beneficio", color: "#22c55e" },
} satisfies ChartConfig

// --- AQUÍ ESTÁ LA MAGIA PARA EL GRÁFICO ---
// Creamos una etiqueta personalizada para el eje X
const CustomXAxisTick = ({ x, y, payload, data }: any) => {
  const mesData = data.find((item: any) => item.month === payload.value)
  const valor = mesData && Number.isFinite(mesData.profit)
    ? Number(mesData.profit).toFixed(2)
    : "0.00"
  const hasNetProfit = mesData?.netProfit !== null && mesData?.netProfit !== undefined && Number.isFinite(Number(mesData.netProfit))

  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={0} dy={14} textAnchor="middle" fill="var(--color-muted-foreground)" fontSize={12}>
        {payload.value}
      </text>
      <text x={0} y={0} dy={30} textAnchor="middle" fill="var(--color-foreground)" fontSize={11} fontWeight="600">
        {valor} €
      </text>
      {hasNetProfit && (
        <text x={0} y={0} dy={44} textAnchor="middle" fill="var(--color-muted-foreground)" fontSize={10} fontStyle="italic" fontWeight="300">
          Neto: {Number(mesData.netProfit).toFixed(2)} €
        </text>
      )}
    </g>
  )
}

export function Dashboard() {
  // products: solo lo del negocio. Las ventas «No apto» (personales) no cuentan en el
  // resumen, el IVA ni las exportaciones; sí en DAC7, porque las plataformas las informan igual.
  const [allProducts, setAllProducts] = useState<any[]>(() => peek(PRODUCTS_KEY) ?? [])
  // Exportar y emitir facturas esperan a los datos actuales: nunca salen de lo recordado.
  const [fresh, setFresh] = useState(false)
  const lastLoad = useRef(0)
  const products = useMemo(() => allProducts.filter((p) => !isPersonalSale(p)), [allProducts])
  const [loadError, setLoadError] = useState<string | null>(null)
  
  const thisYear = new Date().getFullYear()
  const [date, setDate] = useState<DateRange | undefined>({
    from: new Date(thisYear, 0, 1),
    to: new Date(thisYear, 11, 31),
  })

  const now = new Date()
  const [ivaYear, setIvaYear] = useState(String(now.getFullYear()))
  const [ivaQuarter, setIvaQuarter] = useState(String(Math.floor(now.getMonth() / 3) + 1))
  const [exporting, setExporting] = useState(false)
  const [exportStep, setExportStep] = useState("")
  const [batchOpen, setBatchOpen] = useState(false)
  const userRole = useUserRole()

  // Administrador: ZIP con los CSV y las facturas en PDF. Invitado: solo los CSV
  // (las facturas del almacén solo las puede descargar el administrador).
  const handleExport = async () => {
    setExporting(true)
    try {
      if (userRole === "admin") {
        const r = await downloadGestorZip(products, Number(ivaYear), Number(ivaQuarter), setExportStep)
        notify(
          r.problems
            ? `ZIP descargado: ${r.purchases} facturas de compra y ${r.sales} de venta. Hay ${r.problems} cosas pendientes: míralas en LEEME.txt.`
            : `ZIP descargado: ${r.purchases} facturas de compra y ${r.sales} de venta.`,
          r.problems ? "info" : "success",
        )
      } else {
        await downloadQuarterlyExport(products, Number(ivaYear), Number(ivaQuarter))
      }
    } catch (err) {
      console.error("Error al exportar:", err)
      notify(`No se ha podido generar la exportación.\n${err instanceof Error ? err.message : ""}`, "error")
    } finally {
      setExporting(false)
      setExportStep("")
    }
  }

  const loadProducts = () => {
    const n = ++lastLoad.current // solo cuenta la última petición
    fetchProductList()
      .then((data) => {
        if (n !== lastLoad.current) return
        setAllProducts((prev) => (sameData(prev, data) ? prev : data))
        setFresh(true)
        setLoadError(null)
      })
      .catch((err) => {
        if (n !== lastLoad.current) return
        console.error("Error al cargar dashboard:", err)
        setLoadError(describeFetchFailure(err))
        setAllProducts([])
      })
  }

  useEffect(() => {
    loadProducts()
  }, [])

  // --- ESTADOS Y LÓGICA PARA NAVEGAR POR EL GRÁFICO ---
  const [chartEndDate, setChartEndDate] = useState<Date>(new Date())

  const handlePrevMonth = () => {
    setChartEndDate(prev => {
      const newDate = new Date(prev)
      newDate.setMonth(newDate.getMonth() - 1)
      return newDate
    })
  }

  const handleNextMonth = () => {
    setChartEndDate(prev => {
      const newDate = new Date(prev)
      newDate.setMonth(newDate.getMonth() + 1)
      return newDate
    })
  }

  // Calculamos el texto del periodo (ej: abril 2026 - agosto 2026)
  const dateFormatter = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' })
  const chartStartDate = new Date(chartEndDate.getFullYear(), chartEndDate.getMonth() - 4, 1)
  const periodText = `${dateFormatter.format(chartStartDate)} - ${dateFormatter.format(chartEndDate)}`
  // ----------------------------------------------------

  const filteredProducts = products.filter((p) => {
    if (!date?.from) return true 
    
    const referenceDateStr = p.sellDate || p.purchaseDate || new Date().toISOString()
    const pDate = new Date(referenceDateStr)
    const from = date.from
    const to = date.to || date.from
    
    const toEnd = new Date(to)
    toEnd.setHours(23, 59, 59, 999)

    return pDate >= from && pDate <= toEnd
  })

  const capitalEnStock = products
    .filter((p) => (p.status === 'DISPONIBLE' || p.status === 'RESERVA') && p.isPaid)
    .reduce((sum, p) => sum + (p.purchasePrice || 0) + (p.additionalPrice || 0), 0)

  const pagosPendientes = products
    .filter((p) => (p.status === 'DISPONIBLE' || p.status === 'RESERVA') && !p.isPaid)
    .reduce((sum, p) => sum + (p.purchasePrice || 0) + (p.additionalPrice || 0), 0)

  // Cobros pendientes de ventas + reembolsos pendientes de compras en devolución.
  // Las devoluciones no se consideran ventas y su importe esperado es el precio de compra.
  // Como «Capital en stock» y «Pagos pendientes», es un estado actual: no depende del filtro de fechas.
  const reembolsosPendientes = products
    .filter((p) => p.status === 'DEVOLUCION' && !p.isCollected)
    .reduce((sum, p) => sum + (Number(p.purchasePrice) || 0), 0)

  const cobrosPendientesVentas = products
    .filter((p) => (p.status === 'PENDIENTE' || p.status === 'ENVIO') && !p.isCollected && p.sellPrice != null)
    .reduce((sum, p) => sum + (Number(p.sellPrice) || 0), 0)

  const cobrosPendientes = cobrosPendientesVentas + reembolsosPendientes

  const facturacionTotal = filteredProducts
    .filter((p) => (p.status === 'VENDIDO' || p.status === 'PENDIENTE' || p.status === 'ENVIO') && p.sellPrice != null)
    .reduce((sum, p) => {
      return sum + (parseFloat(p.sellPrice) || 0)
    }, 0)

  const salesInFilteredPeriod = filteredProducts.filter(
    (p) => ["VENDIDO", "PENDIENTE", "ENVIO"].includes(p.status) && p.sellPrice != null,
  )

  // Beneficio operativo: no usamos salePayout para evitar restar comisiones dos veces.
  // Solo descontamos costes de envío de salida cuando se han registrado explícitamente.
  const beneficioBruto = salesInFilteredPeriod.reduce((sum, p) => {
    const cost = (Number(p.purchasePrice) || 0) + (Number(p.additionalPrice) || 0)
    const shipping = Number(p.outboundShippingCost) || 0
    return sum + ((Number(p.sellPrice) || 0) - cost - shipping)
  }, 0)

  const costeTotalSalidas = salesInFilteredPeriod.reduce(
    (sum, p) => sum + (Number(p.purchasePrice) || 0) + (Number(p.additionalPrice) || 0) + (Number(p.outboundShippingCost) || 0),
    0,
  )
  const roiMedio = costeTotalSalidas > 0 ? (beneficioBruto / costeTotalSalidas) * 100 : 0

  // Estimación sencilla para control de caja. No sustituye la liquidación del gestor.
  // El periodo se controla con los selectores de trimestre y año compartidos con la tarjeta fiscal.
  const fiscalYear = Number(ivaYear)
  const { start: ivaStart, end: ivaEnd } = quarterRange(fiscalYear, Number(ivaQuarter))

  // Compras del trimestre que necesitan factura (todas menos REBU) y no la tienen.
  const quarterPurchasesWithoutInvoice = products.filter((p) => {
    if (!p.purchaseDate) return false
    const date = new Date(p.purchaseDate)
    if (date < ivaStart || date >= ivaEnd) return false
    const status = purchaseInvoiceStatus(p)
    return status === "missing" || status === "no-regime"
  })

  // Cada venta cuenta en el trimestre de su devengo; con devengo pendiente, en ninguno.
  const ivaQuarterSales = products.filter((p) => {
    if (!["VENDIDO", "PENDIENTE", "ENVIO"].includes(p.status) || p.sellPrice == null || !saleAccrualDate(p)) return false
    const saleDate = new Date(saleAccrualDate(p))
    // Solo operaciones desde el alta como autónomo y dentro del trimestre seleccionado.
    return saleDate >= BUSINESS_START_DATE && saleDate >= ivaStart && saleDate < ivaEnd
  })

  const rebusSales = ivaQuarterSales.filter((p) => !p.fiscalRegime || p.fiscalRegime === "REBU")

  // Revisión necesaria: operaciones desde el alta que siguen sin régimen fiscal indicado.
  // Los registros anteriores al 28/09/2026 se consideran anteriores al inicio de actividad.
  // Las compras en devolución no cuentan: se van a recuperar y no hay nada que corregir.
  // Las de factura pedida tampoco: el régimen se sabrá cuando llegue la factura.
  const purchasesNeedsReview = products.filter((p) => {
    if (!p.purchaseDate || p.purchaseFiscalRegime || p.status === "DEVOLUCION") return false
    // Ni las que el vendedor no factura: sin factura no hay IVA que deducir ni nada más que decidir.
    if (p.invoiceRequest === "PEDIDA" || p.invoiceRequest === "NO_DISPONIBLE") return false
    return new Date(p.purchaseDate) >= BUSINESS_START_DATE
  })
  // Las ventas en efectivo no cuentan: en la ficha no se les puede elegir régimen,
  // así que no hay nada que corregir desde la app.
  const salesNeedsReview = products.filter((p) => {
    if (!p.sellDate || p.sellPrice == null || p.fiscalRegime) return false
    if (String(p.sellPlatform || "").toLowerCase() === "efectivo") return false
    if (!["VENDIDO", "PENDIENTE", "ENVIO"].includes(p.status)) return false
    // Con devengo pendiente (entradas sin entregar ni cobrar), se revisará cuando llegue.
    if (!saleAccrualDate(p)) return false
    return new Date(p.sellDate) >= BUSINESS_START_DATE
  })
  const reviewCount = purchasesNeedsReview.length + salesNeedsReview.length
  const reviewPurchaseTotal = purchasesNeedsReview.reduce(
    (sum, p) => sum + (Number(p.purchasePrice) || 0) + (Number(p.additionalPrice) || 0), 0,
  )
  const reviewSalesTotal = salesNeedsReview.reduce((sum, p) => sum + (Number(p.sellPrice) || 0), 0)
  const ivaRebuEstimado = rebusSales.reduce((sum, p) => {
    const margin = (Number(p.sellPrice) || 0) - (Number(p.purchasePrice) || 0)
    return sum + (margin > 0 ? margin * 21 / 121 : 0)
  }, 0)

  // El modelo 130 se calcula sobre el rendimiento acumulado del año y se regulariza
  // con pagos anteriores. Como el ERP no registra esos pagos, mostramos el 20% orientativo
  // antes de descontarlos, hasta el final del trimestre seleccionado.
  const yearToQuarterSales = products.filter((p) => {
    if (!["VENDIDO", "PENDIENTE", "ENVIO"].includes(p.status) || p.sellPrice == null || !saleAccrualDate(p)) return false
    const saleDate = new Date(saleAccrualDate(p))
    return saleDate >= BUSINESS_START_DATE && saleDate >= new Date(fiscalYear, 0, 1) && saleDate < ivaEnd
  })
  const beneficioAcumuladoPeriodo = yearToQuarterSales.reduce((sum, p) =>
    sum + (Number(p.sellPrice) || 0) - (Number(p.purchasePrice) || 0) - (Number(p.additionalPrice) || 0) - (Number(p.outboundShippingCost) || 0), 0)
    
  const modelo130Orientativo = Math.max(0, beneficioAcumuladoPeriodo) * 0.20

  // 1. IVA de todas las ventas del trimestre (lo que cobras de IVA).
  //    REBU y ventas sin régimen: sobre el margen positivo. General: sobre el precio.
  const ivaGeneralVentas = ivaQuarterSales.reduce((sum, p) => {
    const price = Number(p.sellPrice) || 0
    if (p.fiscalRegime === "GENERAL_21") return sum + price * 21 / 121
    if (p.fiscalRegime === "GENERAL_10") return sum + price * 10 / 110
    return sum
  }, 0)
  const ivaVentas = ivaRebuEstimado + ivaGeneralVentas

  // 2. IVA deducible de las compras del trimestre: con IVA y con la factura ya subida
  //    (las pedidas se deducen cuando llegue la factura). Sin devoluciones.
  const ivaCompras = products.reduce((sum, p) => {
    if (!p.purchaseDate || p.status === "DEVOLUCION" || !p.facturaUrl) return sum
    const date = new Date(p.purchaseDate)
    if (date < BUSINESS_START_DATE || date < ivaStart || date >= ivaEnd) return sum
    if (p.purchaseFiscalRegime !== "GENERAL_21" && p.purchaseFiscalRegime !== "CUSTOM_VAT") return sum
    const tax = calculatePurchaseTax(Number(p.purchasePrice) || 0, p.purchaseFiscalRegime, p.purchaseVatRate)
    return sum + (tax.isValid ? tax.vat : 0)
  }, 0)

  // 3. Resultado del IVA: positivo, a pagar; negativo, a compensar (o devolver en el 4T).
  const resultadoIva = ivaVentas - ivaCompras
  const dineroEstimadoPagar = Math.max(0, resultadoIva) + modelo130Orientativo

  const dynamicChartData = useMemo(() => {
    // CAMBIO: Ahora usa chartEndDate en lugar de new Date()
    const current = chartEndDate 
    const currentYear = current.getFullYear()
    const currentMonth = current.getMonth()
    
    const buckets = []
    for (let i = 4; i >= 0; i--) {
      const d = new Date(currentYear, currentMonth - i, 1)
      buckets.push({
        label: format(d, 'MMM', { locale: es }), 
        year: d.getFullYear(),
        monthIndex: d.getMonth(),
        profit: 0,
        netProfit: 0,
        operationCount: 0,
      })
    }

    products.forEach(p => {
      if ((p.status === 'VENDIDO' || p.status === 'PENDIENTE' || p.status === 'ENVIO') && p.sellPrice != null) {
        const dateStr = p.sellDate || p.purchaseDate
        if (!dateStr) return
        
        const pDate = new Date(dateStr)
        const bucket = buckets.find(b => b.year === pDate.getFullYear() && b.monthIndex === pDate.getMonth())
        
        if (bucket) {
          const grossProfit = calculateGrossProfit(p)
          const saleTax = calculateSaleTax(p)
          bucket.profit += grossProfit
          bucket.netProfit += saleTax?.netProfit ?? grossProfit
          bucket.operationCount += 1
        }
      }
    })

    return buckets.map(b => ({
      month: b.label.charAt(0).toUpperCase() + b.label.slice(1),
      profit: b.profit,
      // Cada operación aporta su neto; si falta tributación, aporta su bruto.
      netProfit: b.operationCount > 0 ? b.netProfit : null,
    }))
  // CAMBIO: Añadimos chartEndDate al array de dependencias al final
  }, [products, chartEndDate])

  const countStatusLifetime = (st: string) => products.filter((p) => p.status === st).length
  const countStatusFiltered = (st: string) => filteredProducts.filter((p) => p.status === st).length

  const stockDistributionData = [
    { name: "Disponible", value: countStatusLifetime("DISPONIBLE"), color: "#a1a1aa" },
    { name: "Reserva", value: countStatusLifetime("RESERVA"), color: "#c084fc" },
    { name: "Envío", value: countStatusFiltered("ENVIO"), color: "#fb923c" },
    { name: "Pendiente", value: countStatusFiltered("PENDIENTE"), color: "#facc15" },
    { name: "Vendido", value: countStatusFiltered("VENDIDO"), color: "#4ade80" },
  ]

  const totalArticulosChart = stockDistributionData.reduce((sum, item) => sum + item.value, 0)

  const kpis = [
    { title: "Beneficio operativo", value: beneficioBruto, icon: TrendingUp, sub: `ROI: ${roiMedio.toFixed(2)}%` },
    { title: "Facturación", value: facturacionTotal, icon: Calculator, sub: "Facturación total"},
    { title: "Capital en Stock", value: capitalEnStock, icon: Wallet, sub: "Histórico: Coste sin vender" },
    { title: "Pagos Pendientes", value: pagosPendientes, icon: ArrowUpCircle, sub: "Histórico: Compras sin abonar" },
    {
      title: "Cobros Pendientes",
      value: cobrosPendientes,
      icon: ArrowDownCircle,
      sub: (
        <span className="flex flex-col gap-0.5">
          <span>Histórico: envíos por cobrar</span>
          <span className="italic text-muted-foreground">Reembolsos: {fmt(reembolsosPendientes)}</span>
        </span>
      ),
    },
    { title: "Coste de ventas", value: costeTotalSalidas, icon: TrendingDown, sub: "Compra + extras + envío registrado"},
  ]




  return (
    <div className="flex flex-col gap-6">
      {loadError && <LoadError message={loadError} onRetry={loadProducts} />}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-foreground">Resumen del negocio</h1>
          <p className="text-sm text-muted-foreground mt-1">Resumen financiero de drrsneakers</p>
        </div>

        <div className="grid gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                id="date"
                variant={"outline"}
                className={cn(
                  "w-[260px] justify-start text-left font-normal",
                  !date && "text-muted-foreground"
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {date?.from ? (
                  date.to ? (
                    <>
                      {format(date.from, "d LLL, y", { locale: es })} -{" "}
                      {format(date.to, "d LLL, y", { locale: es })}
                    </>
                  ) : (
                    format(date.from, "d LLL, y", { locale: es })
                  )
                ) : (
                  <span>Todo el tiempo</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0 bg-card border-border flex flex-col sm:flex-row" align="end">
              {/* PANEL LATERAL DE ACCESOS RÁPIDOS */}
              <div className="flex flex-col gap-1 p-3 border-b sm:border-b-0 sm:border-r border-border min-w-[170px] bg-muted/20">
                <p className="text-xs font-semibold text-muted-foreground mb-2 px-2">Accesos rápidos</p>
                <Button 
                  variant="ghost" 
                  className="justify-start text-sm h-8"
                  onClick={() => setDate(undefined)}
                >
                  Todo el tiempo
                </Button>
                <Button 
                  variant="ghost" 
                  className="justify-start text-sm h-8"
                  onClick={() => setDate({ from: new Date(thisYear, 0, 1), to: new Date(thisYear, 11, 31) })}
                >
                  Este año ({thisYear})
                </Button>
                <Button 
                  variant="ghost" 
                  className="justify-start text-sm h-8"
                  onClick={() => setDate({ from: subDays(new Date(), 365), to: new Date() })}
                >
                  Últimos 365 días
                </Button>
                <Button 
                  variant="ghost" 
                  className="justify-start text-sm h-8"
                  onClick={() => setDate({ from: subDays(new Date(), 90), to: new Date() })}
                >
                  Últimos 90 días
                </Button>
                <Button 
                  variant="ghost" 
                  className="justify-start text-sm h-8"
                  onClick={() => setDate({ from: subDays(new Date(), 30), to: new Date() })}
                >
                  Últimos 30 días
                </Button>
                <Button 
                  variant="ghost" 
                  className="justify-start text-sm h-8"
                  onClick={() => setDate({ from: subDays(new Date(), 7), to: new Date() })}
                >
                  Últimos 7 días
                </Button>
              </div>

              {/* CALENDARIO ESTÁNDAR */}
              <Calendar
                initialFocus
                mode="range"
                defaultMonth={date?.from}
                selected={date}
                onSelect={setDate}
                numberOfMonths={2}
                locale={es}
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpis.map(({ title, value, icon: Icon, sub }, index) => {
          // El primer indicador (beneficio operativo) va destacado.
          const hero = index === 0
          return (
            <Card key={title} className={cn(hero && "border-transparent bg-linear-to-br from-[oklch(0.76_0.11_190)] to-[oklch(0.62_0.1_195)] text-primary-foreground")}>
              <CardHeader className="pb-2 pt-5 px-5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className={cn("font-sans text-[11px] font-semibold uppercase tracking-wider", hero ? "text-primary-foreground/75" : "text-muted-foreground")}>{title}</CardTitle>
                  <Icon className={cn("size-4 shrink-0", hero ? "text-primary-foreground/70" : "text-muted-foreground")} />
                </div>
              </CardHeader>
              <CardContent className="px-5 pb-5">
                <p className="font-display text-2xl font-bold tabular-nums"><CountUp value={value} format={fmt} /></p>
                <div className={cn("text-[11px] mt-1.5", hero ? "text-primary-foreground/75" : "text-muted-foreground")}>{sub}</div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      {batchOpen && (
        <InvoiceBatchDialog
          products={products}
          year={Number(ivaYear)}
          quarter={Number(ivaQuarter)}
          onClose={() => setBatchOpen(false)}
          onDone={() => {
            setBatchOpen(false)
            loadProducts()
          }}
        />
      )}

      {/* ESTIMACIÓN FISCAL SENCILLA */}
      <Card>
        <CardHeader className="px-6 pt-6 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-primary/10 p-2 text-primary"><ReceiptText className="size-5" /></div>
            <div>
              <CardTitle className="text-base font-semibold text-foreground">Estimación fiscal</CardTitle>
              <p className="text-sm text-muted-foreground mt-1">Una orientación de cuánto reservar para impuestos en el periodo seleccionado.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={ivaQuarter} onValueChange={setIvaQuarter}>
              <SelectTrigger className="w-[130px] bg-background"><SelectValue placeholder="Trimestre" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="1">1.º trimestre</SelectItem>
                <SelectItem value="2">2.º trimestre</SelectItem>
                <SelectItem value="3">3.º trimestre</SelectItem>
                <SelectItem value="4">4.º trimestre</SelectItem>
              </SelectContent>
            </Select>
            <Select value={ivaYear} onValueChange={setIvaYear}>
              <SelectTrigger className="w-[110px] bg-background"><SelectValue placeholder="Año" /></SelectTrigger>
              <SelectContent>
                {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((year) => (
                  <SelectItem key={year} value={String(year)}>{year}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={handleExport} disabled={exporting || !fresh || products.length === 0}>
              <Download className="size-4" />
              {exporting ? exportStep || "Generando…" : "Exportar para el gestor"}
            </Button>
            {userRole === "admin" && (
              <Button variant="outline" onClick={() => setBatchOpen(true)} disabled={!fresh || products.length === 0}>
                <FileText className="size-4" />
                Emitir facturas ({pendingInvoiceSales(products, Number(ivaYear), Number(ivaQuarter)).length})
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="px-6 pb-6">
          {quarterPurchasesWithoutInvoice.length > 0 && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
              <AlertTriangle className="size-4 shrink-0 mt-0.5" />
              <p>
                {quarterPurchasesWithoutInvoice.length === 1
                  ? "1 compra de este trimestre no tiene factura"
                  : `${quarterPurchasesWithoutInvoice.length} compras de este trimestre no tienen factura`}
                {" "}(o les falta el régimen de compra). Complétalas antes de enviar la exportación a tu gestor; en el inventario aparecen marcadas en rojo.
              </p>
            </div>
          )}
          <div className="rounded-xl border border-border/60 bg-background/50 p-5">
            <div className="grid gap-2 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-muted-foreground">1. IVA de tus ventas</span>
                <span className="font-semibold tabular-nums">{fmt(ivaVentas)}</span>
              </div>
              <p className="-mt-1 text-xs text-muted-foreground">
                REBU (sobre el margen) {fmt(ivaRebuEstimado)} · Régimen general (21 % y 10 %) {fmt(ivaGeneralVentas)}
              </p>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-muted-foreground">2. IVA deducible de tus compras</span>
                <span className="font-semibold tabular-nums">− {fmt(ivaCompras)}</span>
              </div>
              <p className="-mt-1 text-xs text-muted-foreground">Compras con IVA y factura subida. Las pedidas se cuentan cuando llegue la factura.</p>
              <div className="mt-1 flex items-baseline justify-between gap-3 border-t border-border/60 pt-2">
                <span className="font-medium">3. Resultado del IVA</span>
                <span className={`font-bold tabular-nums ${resultadoIva < 0 ? "text-emerald-500" : ""}`}>{fmt(resultadoIva)}</span>
              </div>
              <p className="-mt-1 text-xs text-muted-foreground">
                {resultadoIva < 0
                  ? Number(ivaQuarter) === 4
                    ? "A tu favor: en el 4.º trimestre puedes pedir que te lo devuelvan."
                    : "A tu favor: se compensa en los trimestres siguientes."
                  : "A pagar en el modelo 303."}
              </p>
              <div className="flex items-baseline justify-between gap-3 pt-1">
                <span className="text-muted-foreground">Reserva IRPF (modelo 130, 20 % del beneficio del año)</span>
                <span className="font-semibold tabular-nums">{fmt(modelo130Orientativo)}</span>
              </div>
            </div>
            <div className="mt-4 border-t border-border/60 pt-3">
              <p className="text-sm text-muted-foreground">Dinero estimado a pagar / reservar</p>
              <p className="text-3xl font-bold tracking-tight mt-1">{fmt(dineroEstimadoPagar)}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Resultado del IVA (si es a pagar) más la reserva del IRPF.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2 mt-4 text-xs text-muted-foreground leading-relaxed">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            <p>
              Es una estimación simplificada para controlar tu caja, no una liquidación exacta ni una estimación de devoluciones. Solo considera operaciones desde el 28/09/2026. Las ventas cuentan en el trimestre de su devengo; las exportaciones, intracomunitarias y no sujetas no llevan IVA español. No incluye el IVA de gastos generales. El modelo 130 se aproxima al 20% del beneficio registrado acumulado hasta el trimestre seleccionado, sin descontar pagos anteriores ni incluir gastos generales, retenciones u otros ajustes. Contrasta el importe real con tu gestor.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* REVISIÓN NECESARIA: solo operaciones posteriores al alta */}
      <Card className="border-amber-500/30">
        <CardHeader className="px-6 pt-5 pb-3">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-amber-500/10 p-2 text-amber-600">
              <AlertTriangle className="size-5" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold text-foreground">Revisión necesaria</CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                Compras y ventas desde el 28 de septiembre de 2026 que todavía no tienen régimen fiscal indicado.
                Los registros anteriores a esa fecha no se incluyen aquí.
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="px-6 pb-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border border-border/60 bg-background/50 p-4">
              <p className="text-xs text-muted-foreground">Operaciones por revisar</p>
              <p className="text-2xl font-bold mt-1">{reviewCount}</p>
              <p className="text-xs text-muted-foreground mt-1">Compras + ventas</p>
            </div>
            <div className="rounded-lg border border-border/60 bg-background/50 p-4">
              <p className="text-xs text-muted-foreground">Compras por revisar</p>
              <p className="text-2xl font-bold mt-1">{purchasesNeedsReview.length}</p>
              <p className="text-xs text-muted-foreground mt-1">Coste registrado: {fmt(reviewPurchaseTotal)}</p>
            </div>
            <div className="rounded-lg border border-border/60 bg-background/50 p-4">
              <p className="text-xs text-muted-foreground">Ventas por revisar</p>
              <p className="text-2xl font-bold mt-1">{salesNeedsReview.length}</p>
              <p className="text-xs text-muted-foreground mt-1">Importe registrado: {fmt(reviewSalesTotal)}</p>
            </div>
          </div>
          {reviewCount === 0 && (
            <p className="text-xs text-muted-foreground mt-3">
              No hay compras ni ventas posteriores al alta pendientes de revisar por este criterio.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          {/* SUSTITÚYELO POR ESTO: */}
          <CardHeader className="px-6 pt-6 pb-2">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold text-foreground">Beneficio Mensual</CardTitle>
                {/* Texto dinámico con la primera letra en minúscula */}
                <p className="text-sm text-muted-foreground lowercase">
                  {periodText}
                </p>
              </div>
              
              {/* Botones de navegación */}
              <div className="flex items-center gap-1 bg-muted/30 rounded-md border border-border/50 p-1">
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handlePrevMonth}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button 
                  variant="ghost" 
                  size="icon" 
                  className="h-7 w-7" 
                  onClick={handleNextMonth}
                  disabled={chartEndDate >= new Date()} // Evita ir a meses futuros
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="px-6 pb-6">
            <ChartContainer config={barChartConfig} className="h-64 w-full mt-4">
              <BarChart data={dynamicChartData} barSize={32}>
                <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" opacity={0.5} />
                {/* Aquí hemos enlazado nuestra etiqueta personalizada */}
                {/* Hemos añadido height={60} y quitado el dy={10} */}
                <XAxis 
                  dataKey="month" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={<CustomXAxisTick data={dynamicChartData} />} 
                  height={72}
                />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }} tickFormatter={(v) => `${v} €`} dx={-10} />
                {/* La línea del ChartTooltip que abría el recuadro negro ha sido eliminada */}
                <Bar dataKey="profit" fill="var(--color-profit)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="flex flex-col">
          <CardHeader className="px-6 pt-6 pb-0">
            <CardTitle className="text-base font-semibold text-foreground">Distribución del Stock</CardTitle>
            <p className="text-sm text-muted-foreground">Activos totales vs. Salidas del periodo</p>
          </CardHeader>
          <CardContent className="px-6 pb-6 flex-1 flex flex-col justify-center gap-6 mt-4">
            <div className="relative w-full h-[180px] flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={stockDistributionData} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={2} dataKey="value" stroke="none">
                    {stockDistributionData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute flex flex-col items-center justify-center pointer-events-none">
                <span className="text-3xl font-bold text-foreground leading-none">{totalArticulosChart}</span>
                <span className="text-[10px] text-muted-foreground mt-1 uppercase tracking-wider">artículos</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-2 gap-y-3 px-2">
              {stockDistributionData.map((entry) => (
                <div key={entry.name} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="inline-block size-2.5 rounded-full" style={{ backgroundColor: entry.color }} />
                    <span className="text-xs text-muted-foreground">{entry.name}</span>
                  </div>
                  <span className="text-xs font-bold text-foreground">{entry.value}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* DAC7 por plataforma */}
      <Dac7Panel products={allProducts} />

    </div>
  )
}
