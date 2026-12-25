// @ts-nocheck
"use client"

import { startTransition, useState, useEffect, useLayoutEffect, useMemo, useRef, useDeferredValue } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { gsap } from "gsap"
import { prefersReducedMotion } from "@/lib/motion"
import { useUserRole } from "@/components/auth-guard"
import { LoadError } from "@/components/load-error"
import { apiFetch, describeApiError, describeFetchFailure, fetchProductList, PRODUCTS_KEY } from "@/lib/api"
import { peek, remember, sameData } from "@/lib/memory-cache"
import { todayInMadrid } from "@/lib/dates"
import { invoiceViewUrl } from "@/lib/invoices"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { InventoryRow, fmt, type RowActions } from "@/components/inventory-row"
import { ItemSheet } from "@/components/item-sheet"
import { ItemStatus } from "@/lib/data"
import {
  Search,
  Plus,
  Filter,
  Upload,
  X
} from "lucide-react"
import { TooltipProvider } from "@/components/ui/tooltip"

// IMPORTAMOS EL SHEET PARA EL PANEL DE FILTROS
import { 
  Sheet, 
  SheetContent, 
  SheetHeader, 
  SheetTitle, 
  SheetDescription 
} from "@/components/ui/sheet"
import { notify, confirmAction } from "@/components/feedback"

// La lista nueva, conservando los artículos que no han cambiado: esas filas no se repintan.
function keepUnchanged(prev: any[], next: any[]): any[] {
  const byId = new Map(prev.map((p) => [p.id, p]))
  const list = next.map((p) => {
    const old = byId.get(p.id)
    return old && sameData(old, p) ? old : p
  })
  return list.length === prev.length && list.every((p, i) => p === prev[i]) ? prev : list
}

const ALL_STATUSES: ItemStatus[] = ["DISPONIBLE", "RESERVA", "ENVIO", "PENDIENTE", "VENDIDO", "DEVOLUCION"]

export function Inventory() {
  const userRole = useUserRole()
  // Al volver se pinta lo último recibido mientras llega la lista, que se pide siempre.
  const [products, setProducts] = useState<any[]>(() => peek<any[]>(PRODUCTS_KEY) ?? [])
  const [loaded, setLoaded] = useState(false)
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

  // La lista confirmada por el servidor va también en una referencia, para que
  // las respuestas que llegan seguidas partan siempre de la última.
  const productsRef = useRef<any[]>(products)
  const listReady = useRef(products.length > 0)
  const mounted = useRef(false)
  const lastLoad = useRef(0)
  const savedChanges = useRef(0)
  const listAt = useRef(0) // cuándo se pidió la lista: confirmar un cambio no la hace más nueva

  const showProducts = (list: any[]) => {
    productsRef.current = list
    setProducts(list)
  }

  // Pone en la lista un cambio que el servidor ya ha confirmado.
  const applyConfirmed = (change: (list: any[]) => any[]) => {
    savedChanges.current++
    if (!mounted.current || !listReady.current) return
    showProducts(change(productsRef.current))
    if (!listAt.current) return
    remember(PRODUCTS_KEY, productsRef.current, listAt.current)
  }

  const fetchProducts = () => {
    const load = ++lastLoad.current
    const changesBefore = savedChanges.current
    const askedAt = Date.now()
    const outdated = () => !mounted.current || load !== lastLoad.current
    fetchProductList()
      .then((data) => {
        if (outdated()) return
        // Se guardó algo mientras llegaba: esta lista puede ser anterior a eso.
        if (changesBefore !== savedChanges.current) return fetchProducts()
        listReady.current = true
        listAt.current = askedAt
        showProducts(keepUnchanged(productsRef.current, data))
        setLoadError(null)
        setLoaded(true)
      })
      .catch((err) => {
        if (outdated()) return
        console.error("Error al cargar datos:", err)
        listReady.current = false
        waitingAction.current = null
        setLoadError(describeFetchFailure(err))
        showProducts([])
      })
  }

  // Pone enseguida lo que devuelve el servidor al guardar y vuelve a pedir la lista
  // por detrás. La respuesta no trae las facturas de venta: se quedan las que había.
  const applySaved = (saved: any[] = []) => {
    const byId = new Map(saved.filter((p) => p?.id).map((p) => [p.id, p]))
    if (byId.size) {
      applyConfirmed((list) => {
        const known = new Set(list.map((p) => p.id))
        const added = [...byId.values()].filter((p) => !known.has(p.id))
        return [
          ...list.map((p) => (byId.has(p.id) ? { ...p, ...byId.get(p.id) } : p)),
          ...added.map((p) => ({ ...p, saleInvoices: [], linkedInvoice: null })),
        ]
      })
    }
    fetchProducts()
  }

  const applyDeleted = (id: string) => {
    applyConfirmed((list) => list.filter((p) => p.id !== id))
    fetchProducts()
  }

  // Lo guardado, o nada si la respuesta no se puede leer (la lista llega igual por detrás).
  const savedProduct = (res: Response) => res.json().then((p) => [p], () => [])

  useEffect(() => {
    mounted.current = true
    fetchProducts()
    return () => {
      mounted.current = false
    }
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

  // Desde la búsqueda rápida: /erp-negocio/inventario?abrir=<id> abre la ficha de ese producto,
  // siempre con los datos recién pedidos.
  const router = useRouter()
  const openParam = useSearchParams().get("abrir")
  const [handledOpen, setHandledOpen] = useState<string | null>(null)
  if (openParam && openParam !== handledOpen && loaded && products.length) {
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

  const sorted = useMemo(() => [...products].sort((a, b) => {
    const timeA = a.purchaseDate ? new Date(a.purchaseDate).getTime() : 0
    const timeB = b.purchaseDate ? new Date(b.purchaseDate).getTime() : 0
    return timeA - timeB // Más recientes primero
  }), [products])

  // La letra sale en el buscador al momento; la tabla la sigue en cuanto puede.
  const deferredSearch = useDeferredValue(search)

  // EL CEREBRO DEL FILTRADO (Combinando todo)
  const filtered = useMemo(() => {
    const q = deferredSearch.toLowerCase()
    return sorted.filter((item) => {
      // 1. Buscador de texto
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
  }, [sorted, deferredSearch, selectedStatuses, dateFrom, dateTo, saleDateFrom, saleDateTo, selectedPlatforms])

  // Al entrar se pintan primero las filas que caben en pantalla y, justo después, el resto.
  const FIRST_ROWS = 30
  const [allRows, setAllRows] = useState(false)
  const hasRows = products.length > 0
  useEffect(() => {
    if (!hasRows || allRows) return
    const frame = requestAnimationFrame(() => setTimeout(() => startTransition(() => setAllRows(true)), 0))
    return () => cancelAnimationFrame(frame)
  }, [hasRows, allRows])
  const rows = allRows ? filtered : filtered.slice(0, FIRST_ROWS)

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
      await settled(id)
      const res = await apiFetch(`/products/${id}`, { method: 'DELETE' })
      if (res.ok) applyDeleted(id)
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
      await settled(item.id)
      const res = await apiFetch(`/products/${item.id}`, { method: 'DELETE' })
      if (res.ok) applyDeleted(item.id)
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
      await settled(itemToSell.id)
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
        const saved = await savedProduct(res)
        setSellModalOpen(false)
        applySaved(saved)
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
      await settled(itemToEnviado.id)
      const res = await apiFetch(`/products/${itemToEnviado.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PENDIENTE' })
      })
      if (res.ok) {
        const saved = await savedProduct(res)
        setEnviadoModalOpen(false)
        applySaved(saved)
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
      await settled(itemToCobrado.id)
      const res = await apiFetch(`/products/${itemToCobrado.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'VENDIDO', isCollected: true })
      })
      if (res.ok) {
        const saved = await savedProduct(res)
        setCobradoModalOpen(false)
        applySaved(saved)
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
      await settled(id)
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
      if (res.ok) applySaved(await savedProduct(res))
      else notifyFailure("deshacer la venta", res)
    } catch (err) {
      console.error("Error al deshacer:", err)
      notifyFailure("deshacer la venta")
    }
  }

  // Pagado y cobrado cambian en pantalla al pulsar y se guardan por detrás.
  // `wanted` es lo pulsado y aún sin confirmar; en la tabla va por encima de la
  // lista del servidor, así que al fallar basta con quitarlo.
  const wanted = useRef(new Map<string, { isPaid?: boolean; isCollected?: boolean }>())
  const sending = useRef(new Map<string, Promise<boolean | undefined>>())
  const [unconfirmed, setUnconfirmed] = useState<Record<string, { isPaid?: boolean; isCollected?: boolean }>>({})
  const [revertedPaid, setRevertedPaid] = useState<{ id: string; isPaid: boolean } | null>(null)

  const setWanted = (id: string, fields: { isPaid?: boolean; isCollected?: boolean }) => {
    if (Object.keys(fields).length) wanted.current.set(id, fields)
    else wanted.current.delete(id)
    setUnconfirmed(Object.fromEntries(wanted.current))
  }

  // De una en una para cada casilla, en el orden en que se pulsó. Devuelve el valor
  // de «Pagado» que queda si el servidor no lo acepta.
  const sendWanted = async (id: string, field: "isPaid" | "isCollected"): Promise<boolean | undefined> => {
    const action = field === "isPaid" ? "actualizar el pago" : "actualizar el cobro"
    let reverted: boolean | undefined
    let value: boolean | undefined
    while ((value = wanted.current.get(id)?.[field]) !== undefined) {
      let ok = false
      try {
        const response = await apiFetch(`/products/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ [field]: value }),
          keepalive: true, // ya se ve cambiado: debe llegar aunque se cierre la pestaña
        })
        ok = response.ok
        if (ok) applyConfirmed((list) => list.map((p) => p.id === id ? { ...p, [field]: value } : p))
        else notifyFailure(action, response)
      } catch (error) {
        console.error(`Error de red al ${action}:`, error)
        notifyFailure(action)
      }
      // Si entretanto se ha vuelto a pulsar, queda otro valor por enviar.
      const rest = { ...wanted.current.get(id) }
      if (!ok || rest[field] === value) delete rest[field]
      setWanted(id, rest)
      reverted = undefined
      if (!ok && field === "isPaid") {
        const current = productsRef.current.find((p) => p.id === id)
        if (current) {
          reverted = current.isPaid
          setRevertedPaid({ id, isPaid: current.isPaid })
        }
      }
    }
    return reverted
  }

  // Lo que haya pendiente de ese artículo; cualquier otro cambio suyo espera a que acabe.
  const settled = (id: string) => {
    const paid = sending.current.get(`${id}:isPaid`)
    const collected = sending.current.get(`${id}:isCollected`)
    if (paid || collected) return Promise.all([paid, collected]).then(([reverted]) => reverted)
  }

  const toggleField = (id: string, field: "isPaid" | "isCollected", value: boolean, e: React.MouseEvent) => {
    if (userRole !== 'admin') return
    const key = `${id}:${field}`
    // El segundo clic de un doble clic no deshace el primero.
    if (e.detail > 1 && sending.current.has(key)) return
    setWanted(id, { ...wanted.current.get(id), [field]: value })
    if (!sending.current.has(key)) sending.current.set(key, sendWanted(id, field).finally(() => sending.current.delete(key)))
  }

  // Lo recordado sirve para mirar, no para actuar: si la lista aún está llegando,
  // lo pulsado se hace al llegar y con los datos nuevos del artículo.
  const waitingAction = useRef<(() => void) | null>(null)
  const whenLoaded = (run: () => void) => {
    if (loaded) run()
    else waitingAction.current = run
  }
  const withFresh = (id: string, run: (item: any) => void) =>
    whenLoaded(() => {
      const item = productsRef.current.find((p) => p.id === id)
      if (item) run(item)
    })
  useEffect(() => {
    if (!loaded) return
    const run = waitingAction.current
    waitingAction.current = null
    run?.()
  }, [loaded])

  const handleRowClick = (item: any) => {
    setSelectedItem(item)
    setSheetOpen(true)
  }

  // Las filas reciben siempre el mismo objeto (así no se repintan) y este llama
  // a las funciones del último pintado, que ven los datos actuales.
  const latest = useRef<RowActions & { saved: (saved?: any[]) => void; settled: typeof settled; exportWts: () => void }>(null!)
  useLayoutEffect(() => {
    latest.current = {
      saved: applySaved,
      settled,
      exportWts: handleExportWTS,
      open: (item) => withFresh(item.id, handleRowClick),
      setPaid: (id, isPaid, e) => toggleField(id, 'isPaid', isPaid, e),
      setCollected: (id, isCollected, e) => toggleField(id, 'isCollected', isCollected, e),
      refund: (item, e) => { e.stopPropagation(); withFresh(item.id, (it) => handleRefundReceived(it, e)) },
      sell: (item, e) => { e.stopPropagation(); withFresh(item.id, (it) => handleOpenSellModal(it, e)) },
      shipped: (item, e) => { e.stopPropagation(); withFresh(item.id, (it) => handleOpenEnviadoModal(it, e)) },
      closeSale: (item, e) => { e.stopPropagation(); withFresh(item.id, (it) => handleOpenCobradoModal(it, e)) },
      undoSale: (id, e) => { e.stopPropagation(); withFresh(id, () => handleUndoSell(id, e)) },
      viewInvoice: openInvoicePreview,
      remove: (id, e) => { e.stopPropagation(); withFresh(id, () => handleDelete(id, e)) },
    }
  })
  const [rowActions] = useState<RowActions>(() => ({
    open: (item) => latest.current.open(item),
    setPaid: (id, value, e) => latest.current.setPaid(id, value, e),
    setCollected: (id, value, e) => latest.current.setCollected(id, value, e),
    refund: (item, e) => latest.current.refund(item, e),
    sell: (item, e) => latest.current.sell(item, e),
    shipped: (item, e) => latest.current.shipped(item, e),
    closeSale: (item, e) => latest.current.closeSale(item, e),
    undoSale: (id, e) => latest.current.undoSale(id, e),
    viewInvoice: (stored) => latest.current.viewInvoice(stored),
    remove: (id, e) => latest.current.remove(id, e),
  }))
  const [handleSaved] = useState(() => (saved?: any[]) => latest.current.saved(saved))
  const [waitForPending] = useState(() => (id: string) => latest.current.settled(id))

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
            onClick={() => whenLoaded(() => latest.current.exportWts())}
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
                  rows.map((item) => (
                    <InventoryRow key={item.id} item={unconfirmed[item.id] ? { ...item, ...unconfirmed[item.id] } : item} isAdmin={userRole === 'admin'} actions={rowActions} />
                  ))
                )}
              </TableBody>
            </Table>
        </div>

        <ItemSheet item={selectedItem} open={sheetOpen} onOpenChange={setSheetOpen} onSaved={handleSaved} beforeSave={waitForPending} revertedPaid={revertedPaid} userRole={userRole} />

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
