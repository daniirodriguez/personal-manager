"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Package, Search } from "lucide-react"
import { gsap } from "gsap"
import { fetchProductList, PRODUCTS_KEY } from "@/lib/api"
import { peek, sameData } from "@/lib/memory-cache"
import { cn } from "@/lib/utils"
import { businessItems, mainItems } from "@/components/nav-items"
import { prefersReducedMotion } from "@/lib/motion"

interface ProductHit {
  id: string
  name: string
  sku: string
  size?: string
}
interface Option {
  key: string
  label: string
  meta: string
  kind: "product" | "action"
  run: () => void
}

const toHits = (list: unknown[]): ProductHit[] =>
  (list as Record<string, unknown>[]).map((p) => ({
    id: String(p.id),
    name: String(p.name ?? ""),
    sku: String(p.sku ?? ""),
    size: p.size ? String(p.size) : undefined,
  }))

/**
 * Búsqueda rápida (Ctrl+K o el botón «Buscar»): salta a un producto o a un apartado.
 * Al abrirla salen los últimos productos recibidos y se vuelven a pedir por detrás.
 */
export function CommandPalette() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)
  const [products, setProducts] = useState<ProductHit[] | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const show = useCallback(() => {
    setQuery("")
    setIndex(0)
    setOpen(true)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => {
          if (!o) {
            setQuery("")
            setIndex(0)
          }
          return !o
        })
      }
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("open-command-palette", show)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("open-command-palette", show)
    }
  }, [show])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    if (!prefersReducedMotion() && boxRef.current) {
      gsap.fromTo(boxRef.current, { opacity: 0, y: -14, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.38, ease: "back.out(1.6)", clearProps: "transform" })
    }
    let current = true
    const known = peek<unknown[]>(PRODUCTS_KEY)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la memoria se mira al abrir
    if (known) setProducts(toHits(known))
    fetchProductList()
      .then((list) => {
        const hits = toHits(list)
        if (current) setProducts((v) => (sameData(v, hits) ? v : hits))
      })
      .catch(() => {
        if (current) setProducts((v) => v ?? [])
      })
    return () => {
      current = false
    }
  }, [open])

  const close = () => setOpen(false)

  const options = useMemo<Option[]>(() => {
    const q = query.trim().toLowerCase()
    const go = (href: string) => () => router.push(href)
    const pages = [...mainItems.filter((i) => i.href !== "/erp-negocio"), ...businessItems].map((i) => ({
      key: `page:${i.href}`,
      label: `Ir a ${i.label}`,
      meta: "Apartado",
      kind: "action" as const,
      run: go(i.href),
    }))
    const found = (products ?? [])
      .filter((p) => q && (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)))
      .slice(0, 8)
      .map((p) => ({
        key: `p:${p.id}`,
        label: p.name,
        meta: [p.sku, p.size].filter(Boolean).join(" · "),
        kind: "product" as const,
        run: go(`/erp-negocio/inventario?abrir=${encodeURIComponent(p.id)}`),
      }))
    return [...found, ...pages.filter((a) => !q || a.label.toLowerCase().includes(q))]
  }, [query, products, router])

  if (!open) return null

  const run = (o?: Option) => {
    if (!o) return
    close()
    o.run()
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setIndex((i) => (options.length ? (i + 1) % options.length : 0))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setIndex((i) => (options.length ? (i - 1 + options.length) % options.length : 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      run(options[index])
    } else if (e.key === "Escape") {
      close()
    }
  }
  const productCount = options.filter((o) => o.kind === "product").length

  return (
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center bg-black/60 p-4 pt-[12vh] backdrop-blur-xs"
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <div ref={boxRef} role="dialog" aria-modal="true" aria-label="Búsqueda rápida" className="w-full max-w-xl overflow-hidden rounded-[22px] border border-[var(--rim)] bg-popover shadow-[var(--shadow-pop)]">
        <div className="flex items-center gap-3 border-b border-border px-4">
          <Search className="size-4 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setIndex(0)
            }}
            onKeyDown={onKeyDown}
            placeholder="Busca un producto por nombre o SKU, o un apartado…"
            aria-label="Buscar"
            className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border px-1.5 text-[10px] text-muted-foreground">Esc</kbd>
        </div>
        <ul role="listbox" className="max-h-[50vh] overflow-y-auto p-1.5">
          {options.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              {products === null ? "Cargando productos…" : "Sin resultados."}
            </li>
          )}
          {options.map((o, i) => (
            <li key={o.key}>
              {(i === 0 || i === productCount) && (
                <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {o.kind === "product" ? "Productos" : "Apartados"}
                </p>
              )}
              <button
                type="button"
                role="option"
                aria-selected={i === index}
                onMouseEnter={() => setIndex(i)}
                onClick={() => run(o)}
                className={cn("flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm", i === index && "bg-accent")}
              >
                {o.kind === "product" ? <Package className="size-4 text-primary" aria-hidden="true" /> : <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />}
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{o.meta}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
