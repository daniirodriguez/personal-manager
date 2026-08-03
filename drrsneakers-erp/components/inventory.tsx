// @ts-nocheck
"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ScrollArea } from "@/components/ui/scroll-area"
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
  Upload,
  FileText, 
  X,
  LogOut,
  Lock,
  Mail
} from "lucide-react"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://TU-PROYECTO.supabase.co'
const supabaseAnonKey = 'sb_publishable_...'
const supabase = createClient(supabaseUrl, supabaseAnonKey)

function fmt(n: number | null) {
  if (n == null) return "—"
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n)
}

const ALL_STATUSES: ItemStatus[] = ["DISPONIBLE", "RESERVA", "ENVIO", "PENDIENTE", "VENDIDO"]

export function Inventory() {
  const [session, setSession] = useState<any>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [emailInput, setEmailInput] = useState("")
  const [passwordInput, setPasswordInput] = useState("")
  const [loginError, setLoginError] = useState("")

  const [products, setProducts] = useState<any[]>([])
  const [search, setSearch] = useState("")
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  const [selectedStatuses, setSelectedStatuses] = useState<ItemStatus[]>(ALL_STATUSES.filter(s => s !== "VENDIDO"))
  const [selectedItem, setSelectedItem] = useState<any | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [userRole, setUserRole] = useState<string>('guest')

  const [sellModalOpen, setSellModalOpen] = useState(false)
  const [itemToSell, setItemToSell] = useState<any | null>(null)
  const [sellForm, setSellForm] = useState({
    price: "",
    platform: "",
    date: new Date().toISOString().split("T")[0],
  })

  const [enviadoModalOpen, setEnviadoModalOpen] = useState(false)
  const [itemToEnviado, setItemToEnviado] = useState<any | null>(null)

  const [cobradoModalOpen, setCobradoModalOpen] = useState(false)
  const [itemToCobrado, setItemToCobrado] = useState<any | null>(null)

  const [importModalOpen, setImportModalOpen] = useState(false)
  const importTypeRef = useRef<'DISPONIBLE' | 'VENDIDO'>('DISPONIBLE')

  const [invoicePreview, setInvoicePreview] = useState<string | null>(null)

  const fetchProducts = () => {
    fetch('https://personal-erp-backend.onrender.com/products')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setProducts(data)
        } else {
          setProducts([])
        }
      })
      .catch((err) => {
        console.error("Error al cargar datos:", err)
        setProducts([])
      })
  }

  useEffect(() => {
    async function initAuth() {
      const { data: { session } } = await supabase.auth.getSession()
      setSession(session)
      if (session?.user?.app_metadata?.role) {
        setUserRole(session.user.app_metadata.role)
      }
      setLoadingSession(false)
      if (session) {
        fetchProducts()
      }
    }
    initAuth()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
      if (session?.user?.app_metadata?.role) {
        setUserRole(session.user.app_metadata.role)
      } else {
        setUserRole('guest')
      }
      if (session) fetchProducts()
    })

    return () => subscription.unsubscribe()
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError("")
    const { data, error } = await supabase.auth.signInWithPassword({
      email: emailInput,
      password: passwordInput,
    })

    if (error) {
      setLoginError("Credenciales incorrectas o error al iniciar sesión.")
    } else {
      setSession(data.session)
      if (data.session?.user?.app_metadata?.role) {
        setUserRole(data.session.user.app_metadata.role)
      }
      fetchProducts()
    }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setSession(null)
    setUserRole('guest')
    setProducts([])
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
            location: "CASA",
            sellPrice: parseFloat(cols[8]?.replace(',', '.')) || 0, 
            sellPlatform: cols[9]?.trim() || "Desconocida", 
            sellDate: parseDate(cols[10]) 
          }
        }

        try {
          const res = await fetch('https://personal-erp-backend.onrender.com/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyData)
          })
          
          if (res.ok) success++
          else {
            errors++
          }
        } catch (err) {
          errors++
        }
      }

      alert(`Importación completada:\n✅ ${success} añadidos\n❌ ${errors} errores`)
      fetchProducts()
    }
    
    reader.readAsText(file)
    e.target.value = '' 
  }

  const toggleStatus = (s: ItemStatus) => {
    setSelectedStatuses((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
    )
  }

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (userRole !== 'admin') return
    if (!window.confirm("¿Seguro que quieres borrar este artículo definitivamente?")) return
    try {
      const res = await fetch(`https://personal-erp-backend.onrender.com/products/${id}`, { method: 'DELETE' })
      if (res.ok) fetchProducts()
    } catch (err) {
      console.error("Error al borrar:", err)
    }
  }

  const handleOpenSellModal = (item: any, e: React.MouseEvent) => {
    e.stopPropagation()
    if (userRole !== 'admin') return
    setItemToSell(item)
    setSellForm({
      price: "",
      platform: "",
      date: new Date().toISOString().split("T")[0],
    })
    setSellModalOpen(true)
  }

  const handleConfirmSell = async (e: React.FormEvent) => {
    e.preventDefault()
    if (userRole !== 'admin') return
    if (!itemToSell || !sellForm.price) return

    try {
      const res = await fetch(`https://personal-erp-backend.onrender.com/products/${itemToSell.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'ENVIO',
          sellPrice: parseFloat(sellForm.price),
          sellPlatform: sellForm.platform,
          sellDate: new Date(sellForm.date).toISOString()
        })
      })
      if (res.ok) {
        setSellModalOpen(false)
        fetchProducts()
      } else {
        const err = await res.json()
        alert("Error al vender: " + JSON.stringify(err.message || err))
      }
    } catch (err) {
      console.error("Error al vender:", err)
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
      const res = await fetch(`https://personal-erp-backend.onrender.com/products/${itemToEnviado.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PENDIENTE' })
      })
      if (res.ok) {
        setEnviadoModalOpen(false)
        fetchProducts()
      } else {
        const err = await res.json()
        alert("Error al marcar como enviado: " + JSON.stringify(err.message || err))
      }
    } catch (err) {
      console.error("Error al enviar:", err)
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
      const res = await fetch(`https://personal-erp-backend.onrender.com/products/${itemToCobrado.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'VENDIDO' })
      })
      if (res.ok) {
        setCobradoModalOpen(false)
        fetchProducts()
      } else {
        const err = await res.json()
        alert("Error al marcar como cobrado: " + JSON.stringify(err.message || err))
      }
    } catch (err) {
      console.error("Error al cobrar:", err)
    }
  }

  const handleUndoSell = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (userRole !== 'admin') return
    if (!window.confirm("¿Deshacer venta y devolver al stock?")) return
    try {
      const res = await fetch(`https://personal-erp-backend.onrender.com/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'DISPONIBLE', sellPrice: null, sellPlatform: null, sellDate: null })
      })
      if (res.ok) fetchProducts()
    } catch (err) {
      console.error("Error al deshacer:", err)
    }
  }

  const marcarComoPagado = async (id: number) => {
    if (userRole !== 'admin') return
    try {
      const response = await fetch(`https://personal-erp-backend.onrender.com/products/${id}`, {
        method: 'PATCH', 
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ isPaid: true }),
      });

      if (response.ok) {
        setProducts((prevProducts) => 
          prevProducts.map((p) => 
            p.id === id ? { ...p, isPaid: true } : p
          )
        );
      } else {
        console.error("Error al actualizar el pago en el servidor");
      }
    } catch (error) {
      console.error("Error de red al actualizar el pago:", error);
    }
  };

  const filtered = useMemo(() => {
    const sorted = [...products].sort((a, b) => {
      const timeA = a.purchaseDate ? new Date(a.purchaseDate).getTime() : 0
      const timeB = b.purchaseDate ? new Date(b.purchaseDate).getTime() : 0
      return timeA - timeB
    })

    return sorted.filter((item) => {
      const q = search.toLowerCase()
      const matchSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.brand?.toLowerCase().includes(q) ||
        item.supplier?.toLowerCase().includes(q)
      const matchStatus = selectedStatuses.includes(item.status)
      
      const prodDate = item.purchaseDate ? item.purchaseDate.split('T')[0] : ''
      const matchFrom = !dateFrom || prodDate >= dateFrom
      const matchTo = !dateTo || prodDate <= dateTo
      return matchSearch && matchStatus && matchFrom && matchTo
    })
  }, [products, search, selectedStatuses, dateFrom, dateTo])

  const handleRowClick = (item: any) => {
    setSelectedItem({
      ...item,
      totalCost: (item.purchasePrice || 0) + (item.additionalPrice || 0),
      basePurchasePrice: item.purchasePrice,
      extraCosts: item.additionalPrice || 0,
      salePrice: item.sellPrice ? parseFloat(item.sellPrice) : null,
      salePlatform: item.sellPlatform,
      saleDate: item.sellDate,
      profit: item.sellPrice ? parseFloat(item.sellPrice) - ((item.purchasePrice || 0) + (item.additionalPrice || 0)) : null,
      roi: item.sellPrice && ((item.purchasePrice || 0) + (item.additionalPrice || 0)) > 0 
        ? ((parseFloat(item.sellPrice) - ((item.purchasePrice || 0) + (item.additionalPrice || 0))) / ((item.purchasePrice || 0) + (item.additionalPrice || 0))) * 100 
        : null
    })
    setSheetOpen(true)
  }

  const activeFilters = ALL_STATUSES.length - selectedStatuses.length

  if (loadingSession) {
    return <div className="flex h-screen items-center justify-center text-muted-foreground text-sm">Cargando sistema...</div>
  }

  // PANTALLA DE LOGIN SI NO HAY SESIÓN ACTIVA
  if (!session) {
    return (
      <div className="flex min-h-[80vh] items-center justify-center p-4">
        <div className="w-full max-w-md p-8 rounded-2xl bg-card border border-border shadow-xl space-y-6">
          <div className="space-y-2 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">drrsneakers ERP</h1>
            <p className="text-sm text-muted-foreground">Introduce tus credenciales para acceder</p>
          </div>

          {loginError && (
            <div className="p-3 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg text-center">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Correo electrónico</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  type="email"
                  placeholder="tucorreo@email.com"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  required
                  className="pl-9 bg-background text-foreground"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Contraseña</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  type="password"
                  placeholder="••••••••"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  required
                  className="pl-9 bg-background text-foreground"
                />
              </div>
            </div>

            <Button type="submit" className="w-full font-medium">
              Iniciar Sesión
            </Button>
          </form>
        </div>
      </div>
    )
  }

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-4 h-full relative">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-foreground">Inventario</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              {filtered.length} artículos encontrados {userRole === 'guest' ? "(Modo Invitado - Solo Lectura)" : "(Modo Admin)"}
            </p>
          </div>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleLogout} 
            className="gap-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <LogOut className="size-3.5" />
            Cerrar sesión
          </Button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
            <Input
              placeholder="Buscar por nombre, SKU, proveedor…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-sm bg-background"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 text-sm w-36 bg-background"
            />
            <span className="text-muted-foreground text-xs">—</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 text-sm w-36 bg-background"
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex items-center gap-2 h-9 px-3 rounded-md border border-input bg-background text-sm font-medium shadow-xs hover:bg-accent hover:text-accent-foreground transition-colors outline-none">
              <Filter className="size-3.5" />
              Estado
              {activeFilters > 0 && (
                <span className="flex size-4 items-center justify-center rounded-full bg-foreground text-background text-[10px] font-bold">
                  {activeFilters}
                </span>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuLabel className="text-xs">Filtrar por estado</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {ALL_STATUSES.map((s) => (
                <DropdownMenuCheckboxItem
                  key={s}
                  checked={selectedStatuses.includes(s)}
                  onCheckedChange={() => toggleStatus(s)}
                  className="text-sm"
                >
                  {s}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="ml-auto flex items-center gap-2">
            <input 
              type="file" 
              accept=".csv" 
              id="csv-upload" 
              className="hidden" 
              onChange={handleFileUpload} 
            />
            
            {userRole === 'admin' && (
              <>
                <Button 
                  size="sm" 
                  variant="outline"
                  className="h-9 gap-2 text-sm bg-background" 
                  onClick={() => setImportModalOpen(true)}
                >
                  <Upload className="size-3.5" />
                  Importar CSV
                </Button>

                <Button 
                  size="sm" 
                  className="h-9 gap-2 text-sm" 
                  onClick={() => {
                    setSelectedItem(null)
                    setSheetOpen(true)
                  }}
                >
                  <Plus className="size-3.5" />
                  Añadir Artículo
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="rounded-lg border border-border overflow-hidden flex-1">
          <ScrollArea className="w-full">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground w-64">Artículo</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Cat.</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">SKU</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Talla</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Estado</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pagado</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right">Coste</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right">Venta</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right">Benef.</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right">ROI</TableHead>
                  <TableHead className="text-xs font-semibold uppercase tracking-wide text-muted-foreground text-center w-32">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={11} className="text-center py-12 text-muted-foreground text-sm">
                      No se encontraron artículos con los filtros actuales.
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((item) => {
                    const totalCost = (item.purchasePrice || 0) + (item.additionalPrice || 0)
                    const hasSold = item.sellPrice != null
                    const profit = hasSold ? item.sellPrice - totalCost : null
                    const roi = hasSold && totalCost > 0 ? (profit! / totalCost) * 100 : null

                    return (
                      <TableRow
                        key={item.id}
                        className="cursor-pointer hover:bg-muted/40 transition-colors"
                        onClick={() => handleRowClick(item)}
                      >
                        <TableCell className="py-3">
                          <div className="flex flex-col">
                            <span className="text-sm font-medium text-foreground truncate max-w-56">
                              {item.name}
                            </span>
                            <span className="text-xs text-muted-foreground">{item.supplier}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{item.category}</TableCell>
                        <TableCell>
                          <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                            {item.sku}
                          </code>
                        </TableCell>
                        <TableCell className="text-sm text-foreground">{item.size}</TableCell>
                        <TableCell>
                          <StatusBadge status={item.status} />
                        </TableCell>
                        <TableCell>
                          {item.isPaid ? (
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
                              Sí
                            </Badge>
                          ) : (
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/20">
                                No
                              </Badge>
                              {userRole === 'admin' && (
                                <Button 
                                  variant="outline" 
                                  size="sm" 
                                  className="h-6 px-2 text-[10px] uppercase tracking-wider font-semibold" 
                                  onClick={(e) => {
                                    e.stopPropagation(); 
                                    marcarComoPagado(item.id);
                                  }}
                                >
                                  Marcar Pagado
                                </Button>
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-right tabular-nums text-foreground font-medium">
                          {fmt(totalCost)}
                        </TableCell>
                        <TableCell className="text-sm text-right tabular-nums text-foreground">
                          {fmt(item.sellPrice)}
                        </TableCell>
                        <TableCell className="text-sm text-right tabular-nums font-semibold">
                          <span className={profit != null && profit > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}>
                            {fmt(profit)}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-right tabular-nums">
                          <span className={roi != null && roi > 0 ? "text-emerald-600 dark:text-emerald-400 font-semibold" : "text-muted-foreground"}>
                            {roi != null ? `${roi.toFixed(1)}%` : "—"}
                          </span>
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-center gap-1">
                            {userRole === 'admin' && (
                              <>
                                {(item.status === 'DISPONIBLE' || item.status === 'RESERVA') && (
                                  <Tooltip>
                                    <TooltipTrigger
                                      onClick={(e) => handleOpenSellModal(item, e)}
                                      className="inline-flex items-center justify-center size-7 rounded-md text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
                                      aria-label="Vender"
                                    >
                                      <Banknote className="size-3.5" />
                                    </TooltipTrigger>
                                    <TooltipContent side="top" className="text-xs">Vender</TooltipContent>
                                  </Tooltip>
                                )}
                                {item.status === 'ENVIO' && (
                                  <Tooltip>
                                    <TooltipTrigger
                                      onClick={(e) => handleOpenEnviadoModal(item, e)}
                                      className="inline-flex items-center justify-center size-7 rounded-md text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
                                      aria-label="Marcar enviado"
                                    >
                                      <PackageCheck className="size-3.5" />
                                    </TooltipTrigger>
                                    <TooltipContent side="top" className="text-xs">Marcar enviado</TooltipContent>
                                  </Tooltip>
                                )}
                                {item.status === 'PENDIENTE' && (
                                  <Tooltip>
                                    <TooltipTrigger
                                      onClick={(e) => handleOpenCobradoModal(item, e)}
                                      className="inline-flex items-center justify-center size-7 rounded-md text-cyan-600 hover:bg-cyan-50 dark:hover:bg-cyan-950/30 transition-colors"
                                      aria-label="Marcar cobrado"
                                    >
                                      <CheckCircle2 className="size-3.5" />
                                    </TooltipTrigger>
                                    <TooltipContent side="top" className="text-xs">Marcar cobrado</TooltipContent>
                                  </Tooltip>
                                )}
                                {(item.status === 'VENDIDO' || item.status === 'PENDIENTE' || item.status === 'ENVIO') && (
                                  <Tooltip>
                                    <TooltipTrigger
                                      onClick={(e) => handleUndoSell(item.id, e)}
                                      className="inline-flex items-center justify-center size-7 rounded-md text-muted-foreground hover:bg-muted transition-colors"
                                      aria-label="Deshacer venta"
                                    >
                                      <RefreshCcw className="size-3.5" />
                                    </TooltipTrigger>
                                    <TooltipContent side="top" className="text-xs">Deshacer venta</TooltipContent>
                                  </Tooltip>
                                )}
                              </>
                            )}

                            {/* El visor de factura se mantiene visible para ambos perfiles */}
                            {item.facturaUrl && (
                              <Tooltip>
                                <TooltipTrigger
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setInvoicePreview(item.facturaUrl)
                                  }}
                                  className="inline-flex items-center justify-center size-7 rounded-md text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                                  aria-label="Ver factura"
                                >
                                  <FileText className="size-3.5" />
                                </TooltipTrigger>
                                <TooltipContent side="top" className="text-xs">Ver factura</TooltipContent>
                              </Tooltip>
                            )}

                            {userRole === 'admin' && (
                              <Tooltip>
                                <TooltipTrigger
                                  onClick={(e) => handleDelete(item.id, e)}
                                  className="inline-flex items-center justify-center size-7 rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                                  aria-label="Eliminar"
                                >
                                  <Trash2 className="size-3.5" />
                                </TooltipTrigger>
                                <TooltipContent side="top" className="text-xs">Eliminar</TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </div>

        <ItemSheet item={selectedItem} open={sheetOpen} onOpenChange={setSheetOpen} onSaved={fetchProducts} />

        {/* MODALES FLOTANTES (Solo accesibles si admin) */}
        {userRole === 'admin' && sellModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs">
            <div className="w-full max-w-md p-6 rounded-xl bg-card border border-border shadow-2xl text-card-foreground space-y-4 animate-in fade-in-50 zoom-in-95">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold tracking-tight">Registrar Venta</h2>
                <p className="text-xs text-muted-foreground">
                  Introduce los detalles de salida para <span className="font-medium text-foreground">{itemToSell?.name}</span>
                </p>
              </div>

              <form onSubmit={handleConfirmSell} className="space-y-4">
                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">Precio de venta (€)</label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={sellForm.price}
                    onChange={(e) => setSellForm({ ...sellForm, price: e.target.value })}
                    required
                    autoFocus
                    className="bg-background text-foreground font-bold text-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">Plataforma / Cliente</label>
                  <Input
                    placeholder="Ej. Wallapop, Vinted..."
                    value={sellForm.platform}
                    onChange={(e) => setSellForm({ ...sellForm, platform: e.target.value })}
                    required
                    className="bg-background text-foreground"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground block mb-1">Fecha de venta</label>
                  <Input
                    type="date"
                    value={sellForm.date}
                    onChange={(e) => setSellForm({ ...sellForm, date: e.target.value })}
                    required
                    className="bg-background text-foreground"
                  />
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 bg-transparent border-border hover:bg-muted"
                    onClick={() => setSellModalOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" className="flex-1 bg-foreground text-background hover:bg-foreground/90 font-medium">
                    Confirmar Venta
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {userRole === 'admin' && enviadoModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs">
            <div className="w-full max-w-sm p-6 rounded-xl bg-card border border-border shadow-2xl text-card-foreground space-y-4 animate-in fade-in-50 zoom-in-95">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold tracking-tight">Confirmar Envío</h2>
                <p className="text-xs text-muted-foreground">
                  ¿Confirmas que ya has enviado el paquete de <span className="font-medium text-foreground">{itemToEnviado?.name}</span> y está en camino?
                </p>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 bg-transparent border-border hover:bg-muted"
                  onClick={() => setEnviadoModalOpen(false)}
                >
                  Cancelar
                </Button>
                <Button 
                  type="button" 
                  className="flex-1 bg-amber-600 text-white hover:bg-amber-700 font-medium"
                  onClick={handleConfirmEnviado}
                >
                  Sí, enviado
                </Button>
              </div>
            </div>
          </div>
        )}

        {userRole === 'admin' && cobradoModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs">
            <div className="w-full max-w-sm p-6 rounded-xl bg-card border border-border shadow-2xl text-card-foreground space-y-4 animate-in fade-in-50 zoom-in-95">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold tracking-tight">Confirmar Cobro</h2>
                <p className="text-xs text-muted-foreground">
                  ¿Confirmas que el dinero de <span className="font-medium text-foreground">{itemToCobrado?.name}</span> ya ha entrado en tu cuenta?
                </p>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 bg-transparent border-border hover:bg-muted"
                  onClick={() => setCobradoModalOpen(false)}
                >
                  Cancelar
                </Button>
                <Button 
                  type="button" 
                  className="flex-1 bg-cyan-600 text-white hover:bg-cyan-700 font-medium"
                  onClick={handleConfirmCobrado}
                >
                  Sí, cobrado
                </Button>
              </div>
            </div>
          </div>
        )}

        {userRole === 'admin' && importModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs">
            <div className="w-full max-w-sm p-6 rounded-xl bg-card border border-border shadow-2xl text-card-foreground space-y-5 animate-in fade-in-50 zoom-in-95">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold tracking-tight">Importar Inventario</h2>
                <p className="text-xs text-muted-foreground">
                  Elige qué tipo de lista vas a subir para aplicar el formato correcto.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <Button
                  onClick={() => {
                    importTypeRef.current = 'DISPONIBLE'
                    document.getElementById('csv-upload')?.click()
                    setImportModalOpen(false)
                  }}
                  className="w-full bg-foreground text-background hover:bg-foreground/90 font-medium"
                >
                  Subir Stock (Disponibles / Reservas)
                </Button>
                
                <Button
                  onClick={() => {
                    importTypeRef.current = 'VENDIDO'
                    document.getElementById('csv-upload')?.click()
                    setImportModalOpen(false)
                  }}
                  className="w-full bg-emerald-600 text-white hover:bg-emerald-700 font-medium"
                >
                  Subir Histórico (Artículos Vendidos)
                </Button>

                <Button
                  variant="outline"
                  className="w-full bg-transparent border-border hover:bg-muted mt-1"
                  onClick={() => setImportModalOpen(false)}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL VISOR DE FACTURAS ESTILO GOOGLE DRIVE */}
        {invoicePreview && (
          <div className="fixed inset-0 z-[100] flex flex-col bg-black/90 backdrop-blur-sm animate-in fade-in-20">
            <div className="flex items-center justify-between p-4 text-white">
              <div className="flex items-center gap-2">
                <FileText className="size-5" />
                <span className="font-medium text-sm">Visualizador de Factura</span>
              </div>
              <Button 
                variant="ghost" 
                size="icon" 
                className="text-white hover:bg-white/20 rounded-full"
                onClick={() => setInvoicePreview(null)}
              >
                <X className="size-5" />
              </Button>
            </div>
            
            <div className="flex-1 w-full max-w-5xl mx-auto p-4 md:p-8 flex items-center justify-center">
              <iframe 
                src={invoicePreview} 
                className="w-full h-full bg-white rounded-lg shadow-2xl"
                title="Factura"
              />
            </div>
          </div>
        )}
      </div>
    </TooltipProvider>
  )
}