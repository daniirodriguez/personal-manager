// @ts-nocheck
"use client"

import { useState, useEffect, useMemo } from "react"
import { format, subDays } from "date-fns"
import { es } from "date-fns/locale"
import { DateRange } from "react-day-picker"
import { Calculator, Calendar as CalendarIcon, TrendingDown } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
// Hemos quitado ChartTooltip y ChartTooltipContent de aquí porque ya no hacen falta
import { ChartConfig, ChartContainer } from "@/components/ui/chart" 
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, XAxis, YAxis } from "recharts"
import { Wallet, ArrowUpCircle, ArrowDownCircle, TrendingUp, Percent, ChevronLeft, ChevronRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Progress } from "@/components/ui/progress"

function fmt(n: number) {
  return new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
}

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" })
}

const barChartConfig = {
  profit: { label: "Beneficio", color: "#22c55e" },
} satisfies ChartConfig

// --- AQUÍ ESTÁ LA MAGIA PARA EL GRÁFICO ---
// Creamos una etiqueta personalizada para el eje X
const CustomXAxisTick = ({ x, y, payload, data }: any) => {
  // Buscamos el mes correspondiente en los datos
  const mesData = data.find((item: any) => item.month === payload.value);
  // Obtenemos el beneficio y forzamos a que tenga 2 decimales
  const valor = mesData && mesData.profit
    ? Number(mesData.profit).toFixed(2)
    : "0.00";

  return (
    <g transform={`translate(${x},${y})`}>
      {/* Primera línea: Nombre del mes */}
      <text x={0} y={0} dy={16} textAnchor="middle" fill="var(--color-muted-foreground)" fontSize={12}>
        {payload.value}
      </text>
      {/* Segunda línea: Cantidad numérica debajo (sin la palabra beneficio) */}
      <text x={0} y={0} dy={32} textAnchor="middle" fill="var(--color-foreground)" fontSize={12} fontWeight="bold">
        {valor} €
      </text>
    </g>
  );
};
// -------------------------------------------

export function Dashboard() {
  const [products, setProducts] = useState<any[]>([])
  
  const [date, setDate] = useState<DateRange | undefined>({
    from: new Date(2026, 0, 1),
    to: new Date(2026, 11, 31),
  })

  const [selectedPlatform, setSelectedPlatform] = useState<string>("")
  const platforms = Array.from(new Set(products.map(p => p.sellPlatform).filter(Boolean))).sort()

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/products`)
      .then((res) => {
        if (!res.ok) throw new Error(`La API respondió con ${res.status}`)
        return res.json()
      })
      .then((data) => {
        if (!Array.isArray(data)) throw new Error("La API no devolvió una lista de productos")
        setProducts(data)
      })
      .catch((err) => {
        console.error("Error al cargar dashboard:", err)
        setProducts([])
      })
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

  const cobrosPendientes = filteredProducts
    .filter((p) => (p.status === 'PENDIENTE' || p.status === 'ENVIO') && !p.isCollected && p.sellPrice != null)
    .reduce((sum, p) => sum + (parseFloat(p.sellPrice) || 0), 0)

  const facturacionTotal = filteredProducts
    .filter((p) => (p.status === 'VENDIDO' || p.status === 'PENDIENTE' || p.status === 'ENVIO') && p.sellPrice != null)
    .reduce((sum, p) => {
      return sum + (parseFloat(p.sellPrice) || 0)
    }, 0)

  const beneficioBruto = filteredProducts
    .filter((p) => (p.status === 'VENDIDO' || p.status === 'PENDIENTE' || p.status === 'ENVIO') && p.sellPrice != null)
    .reduce((sum, p) => {
      const cost = (p.purchasePrice || 0) + (p.additionalPrice || 0)
      return sum + ((parseFloat(p.sellPrice) || 0) - cost)
    }, 0)

  // Modificar

  const beneficioNeto = filteredProducts
    .filter((p) => (p.status === 'VENDIDO' || p.status === 'PENDIENTE' || p.status === 'ENVIO') && p.sellPrice != null)
    .reduce((sum, p) => {
      const cost = (p.purchasePrice || 0) + (p.additionalPrice || 0)
      return sum + ((parseFloat(p.sellPrice) || 0) - cost)
    }, 0)

  const soldItems = filteredProducts.filter((p) => (p.status === 'VENDIDO' || p.status === 'PENDIENTE') && p.sellPrice != null)
  const costeTotalSalidas = soldItems.reduce((sum, p) => sum + (p.purchasePrice || 0) + (p.additionalPrice || 0), 0)
  const roiMedio = costeTotalSalidas > 0 ? (beneficioBruto / costeTotalSalidas) * 100 : 0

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
        profit: 0
      })
    }

    products.forEach(p => {
      if ((p.status === 'VENDIDO' || p.status === 'PENDIENTE' || p.status === 'ENVIO') && p.sellPrice != null) {
        const dateStr = p.sellDate || p.purchaseDate
        if (!dateStr) return
        
        const pDate = new Date(dateStr)
        const bucket = buckets.find(b => b.year === pDate.getFullYear() && b.monthIndex === pDate.getMonth())
        
        if (bucket) {
          const cost = (p.purchasePrice || 0) + (p.additionalPrice || 0)
          bucket.profit += (parseFloat(p.sellPrice) - cost)
        }
      }
    })

    return buckets.map(b => ({
      month: b.label.charAt(0).toUpperCase() + b.label.slice(1),
      profit: b.profit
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
    { title: "Capital en Stock", value: fmt(capitalEnStock), icon: Wallet, sub: "Histórico: Coste sin vender" },
    { title: "Pagos Pendientes", value: fmt(pagosPendientes), icon: ArrowUpCircle, sub: "Histórico: Compras sin abonar" },
    { title: "Cobros Pendientes", value: fmt(cobrosPendientes), icon: ArrowDownCircle, sub: "Envíos por cobrar" },
    { title: "Facturación", value: fmt(facturacionTotal), icon: Calculator, sub: "Facturación total"},
    { title: "Beneficio bruto", value: fmt(beneficioBruto), icon: TrendingUp, sub: `ROI: ${roiMedio.toFixed(2)}%` },
    { title: "Beneficio neto", value: fmt(beneficioNeto), icon: TrendingDown, sub: "a"},
  ]

  const movementsData = [...filteredProducts].sort((a, b) => {
    const dateA = new Date(a.purchaseDate).getTime()
    const dateB = new Date(b.purchaseDate).getTime()
    return dateB - dateA
  }).slice(0, 5).map((p) => ({
    id: p.id,
    description: p.name,
    type: (p.status === 'VENDIDO' || p.status === 'PENDIENTE' || p.status === 'ENVIO') && p.sellPrice != null ? 'sale' : 'purchase',
    date: p.purchaseDate ? p.purchaseDate.split('T')[0] : new Date().toISOString().split('T')[0],
    amount: p.sellPrice ? parseFloat(p.sellPrice) : -((p.purchasePrice || 0) + (p.additionalPrice || 0))
  }))

  // --- LÓGICA DAC7 ---
  const currentYear = new Date().getFullYear()

  const dac7Sales = products.filter(p => {
    // Aquí usamos exactamente tu variable sellPlatform
    const matchesPlatform = p.sellPlatform === selectedPlatform 
    const isSold = (p.status === 'VENDIDO' || p.status === 'PENDIENTE' || p.status === 'ENVIO') && p.sellPrice != null
    const dac7Date = p.accrualDate || p.sellDate

    const isCurrentYear = dac7Date
      ? new Date(dac7Date).getFullYear() === currentYear
      : false

    return matchesPlatform && isSold && isCurrentYear
  })

  const dac7Count = dac7Sales.length
  const dac7Volume = dac7Sales.reduce((sum, p) => sum + (parseFloat(p.sellPrice) || 0), 0)

  const dac7CountPercent = Math.min((dac7Count / 30) * 100, 100)
  const dac7VolumePercent = Math.min((dac7Volume / 2000) * 100, 100)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Resumen financiero de drrsneakers</p>
        </div>

        <div className="grid gap-2">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                id="date"
                variant={"outline"}
                className={cn(
                  "w-[260px] justify-start text-left font-normal bg-card border-border shadow-sm",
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
                  <span>Selecciona un rango</span>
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
                  onClick={() => setDate({ from: new Date(2024, 0, 1), to: new Date() })}
                >
                  Todo el tiempo
                </Button>
                <Button 
                  variant="ghost" 
                  className="justify-start text-sm h-8"
                  onClick={() => setDate({ from: new Date(2026, 0, 1), to: new Date(2026, 11, 31) })}
                >
                  Año 2026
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

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map(({ title, value, icon: Icon, sub }) => (
          <Card key={title} className="border border-border/50 bg-card/40 shadow-sm rounded-xl">
            <CardHeader className="pb-2 pt-5 px-5">
              <div className="flex items-center justify-between">
                <CardTitle className="text-[13px] font-medium text-muted-foreground">{title}</CardTitle>
                <Icon className="size-4 text-muted-foreground" />
              </div>
            </CardHeader>
            <CardContent className="px-5 pb-5">
              <p className="text-2xl font-bold text-foreground tracking-tight">{value}</p>
              <p className="text-[11px] text-muted-foreground mt-1.5">{sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 border border-border/50 bg-card/40 shadow-sm rounded-xl">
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
            <ChartContainer config={barChartConfig} className="h-56 w-full mt-4">
              <BarChart data={dynamicChartData} barSize={32}>
                <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" opacity={0.5} />
                {/* Aquí hemos enlazado nuestra etiqueta personalizada */}
                {/* Hemos añadido height={60} y quitado el dy={10} */}
                <XAxis 
                  dataKey="month" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={<CustomXAxisTick data={dynamicChartData} />} 
                  height={60}
                />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }} tickFormatter={(v) => `${v} €`} dx={-10} />
                {/* La línea del ChartTooltip que abría el recuadro negro ha sido eliminada */}
                <Bar dataKey="profit" fill="var(--color-profit)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="border border-border/50 bg-card/40 shadow-sm rounded-xl flex flex-col">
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

      <Card className="border border-border/50 bg-card/40 shadow-sm rounded-xl">
        <CardHeader className="px-6 pt-6 pb-4">
          <CardTitle className="text-base font-semibold text-foreground">Últimos movimientos</CardTitle>
          <p className="text-sm text-muted-foreground">Actividad en el rango seleccionado</p>
        </CardHeader>
        <CardContent className="px-0 pb-2">
          <Table>
            <TableHeader className="bg-transparent hover:bg-transparent border-t border-border/50">
              <TableRow className="border-border/50 hover:bg-transparent">
                <TableHead className="w-[45%] text-xs font-bold text-foreground px-6">Artículo</TableHead>
                <TableHead className="text-xs font-bold text-foreground">Estado</TableHead>
                <TableHead className="text-xs font-bold text-foreground">Fecha</TableHead>
                <TableHead className="text-xs font-bold text-foreground text-right px-6">Importe</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movementsData.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center py-6 text-muted-foreground text-sm">
                    No hay movimientos en estas fechas.
                  </TableCell>
                </TableRow>
              ) : (
                movementsData.map((m) => (
                  <TableRow key={m.id} className="border-border/30 hover:bg-muted/30">
                    <TableCell className="font-semibold text-sm px-6 py-4">{m.description}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs bg-muted/30 font-medium">
                        {m.type === 'sale' ? 'Venta' : 'Compra'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{fmtDate(m.date)}</TableCell>
                    <TableCell className={`text-sm font-bold text-right tabular-nums px-6 ${m.amount > 0 ? "text-emerald-500" : "text-foreground"}`}>
                      {m.amount > 0 ? "+" : ""}{fmt(m.amount)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
            
      {/* SECCIÓN DAC7 */}
      <Card className="border border-border/50 bg-card/40 shadow-sm rounded-xl">
        <CardHeader className="px-6 pt-6 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base font-semibold text-foreground">Límite Fiscal (DAC7) - {currentYear}</CardTitle>
            <p className="text-sm text-muted-foreground">Monitoriza tus límites legales por plataforma</p>
          </div>
          <Select value={selectedPlatform} onValueChange={setSelectedPlatform}>
            <SelectTrigger className="w-[180px] bg-background">
              <SelectValue placeholder="Plataforma" />
            </SelectTrigger>
            <SelectContent>
              {platforms.map(p => (
                <SelectItem key={p} value={p}>{p}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent className="px-6 pb-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-2">
            
            {/* Límite de Volumen (€) */}
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="font-medium text-muted-foreground">Volumen de ventas</span>
                <span className="font-bold">{fmt(dac7Volume)} / 2.000,00 €</span>
              </div>
              <Progress value={dac7VolumePercent} className={cn("h-2.5", dac7Volume >= 2000 ? "bg-red-500" : "")} />
              <p className="text-xs text-muted-foreground text-right">
                {dac7Volume >= 2000 
                  ? <span className="text-red-500 font-semibold">¡Límite superado!</span> 
                  : `Margen disponible: ${fmt(2000 - dac7Volume)}`}
              </p>
            </div>

            {/* Límite de Transacciones */}
            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="font-medium text-muted-foreground">Número de transacciones</span>
                <span className="font-bold">{dac7Count} / 30 ventas</span>
              </div>
              <Progress value={dac7CountPercent} className={cn("h-2.5", dac7Count >= 30 ? "bg-red-500" : "")} />
              <p className="text-xs text-muted-foreground text-right">
                {dac7Count >= 30 
                  ? <span className="text-red-500 font-semibold">¡Límite superado!</span> 
                  : `Margen disponible: ${30 - dac7Count} ventas`}
              </p>
            </div>

          </div>
        </CardContent>
      </Card>

    </div>
  )
}
