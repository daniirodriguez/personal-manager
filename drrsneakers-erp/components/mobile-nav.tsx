"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { House, Search, Store, TrendingUp, Wallet } from "lucide-react"
import { gsap } from "gsap"
import { cn } from "@/lib/utils"
import { businessItems, isActive, isBusinessPath, openCommandPalette } from "@/components/nav-items"
import { prefersReducedMotion } from "@/lib/motion"

const itemBase =
  "flex flex-col items-center gap-0.5 rounded-full px-1 py-1.5 text-[10px] font-semibold transition-colors"

/**
 * Menú inferior flotante del móvil, en el mismo orden que el ordenador y con
 * Inicio en el centro. «Negocio» abre su menú (Resumen, Inventario, Cuentas).
 */
export function MobileNav() {
  const pathname = usePathname()
  const [bizOpen, setBizOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const inBusiness = isBusinessPath(pathname)

  // Al cambiar de página se cierra el menú de Negocio.
  const [lastPath, setLastPath] = useState(pathname)
  if (lastPath !== pathname) {
    setLastPath(pathname)
    setBizOpen(false)
  }

  useEffect(() => {
    if (!bizOpen || !menuRef.current || prefersReducedMotion()) return
    gsap.fromTo(menuRef.current, { opacity: 0, y: 10, scale: 0.96 }, { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: "back.out(1.6)", clearProps: "transform" })
    gsap.from(menuRef.current.querySelectorAll("a"), { opacity: 0, y: 6, duration: 0.3, stagger: 0.04, ease: "power3.out", clearProps: "transform,opacity" })
  }, [bizOpen])

  useEffect(() => {
    if (!bizOpen) return
    const close = (e: MouseEvent) => {
      if (!(e.target as Element).closest("[data-biz-menu], [data-biz-toggle]")) setBizOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setBizOpen(false)
    document.addEventListener("click", close)
    document.addEventListener("keydown", esc)
    return () => {
      document.removeEventListener("click", close)
      document.removeEventListener("keydown", esc)
    }
  }, [bizOpen])

  const tone = (active: boolean) => (active ? "text-primary" : "text-muted-foreground hover:text-foreground")
  const homeActive = pathname === "/"

  return (
    <nav
      aria-label="Navegación principal"
      data-intro="mobile-nav"
      className="fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 rounded-full border border-[var(--rim)] bg-sidebar/80 p-1.5 shadow-[var(--shadow-pop)] backdrop-blur-xl lg:hidden"
    >
      {bizOpen && (
        <div
          ref={menuRef}
          data-biz-menu
          className="absolute bottom-[calc(100%+10px)] left-0 w-56 rounded-[22px] border border-[var(--rim)] bg-popover p-1.5 shadow-[var(--shadow-pop)]"
        >
          <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Negocio</p>
          {businessItems.map((item) => {
            const Icon = item.icon
            const active = pathname === item.href
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium", active ? "bg-accent text-foreground" : "hover:bg-accent/60")}
              >
                <Icon className="size-[18px] text-primary" aria-hidden="true" />
                {item.label}
              </Link>
            )
          })}
        </div>
      )}

      <ul className="grid grid-cols-5 items-end">
        <li>
          <Link href="/finanzas" className={cn(itemBase, tone(isActive(pathname, "/finanzas")))}>
            <Wallet className="size-5" aria-hidden="true" />
            Finanzas
          </Link>
        </li>
        <li>
          <button
            type="button"
            data-biz-toggle
            aria-expanded={bizOpen}
            onClick={() => setBizOpen((o) => !o)}
            className={cn(itemBase, "w-full", tone(inBusiness))}
          >
            <Store className="size-5" aria-hidden="true" />
            Negocio
          </button>
        </li>
        <li>
          <Link href="/" aria-current={homeActive ? "page" : undefined} className={cn(itemBase, "-mt-7", tone(homeActive))}>
            <span
              className={cn(
                "grid size-[52px] place-items-center rounded-full border shadow-lg shadow-black/40",
                homeActive ? "border-transparent bg-primary text-primary-foreground" : "border-[var(--rim)] bg-card text-foreground",
              )}
            >
              <House className="size-[22px]" aria-hidden="true" />
            </span>
            Inicio
          </Link>
        </li>
        <li>
          <Link href="/inversiones" className={cn(itemBase, tone(isActive(pathname, "/inversiones")))}>
            <TrendingUp className="size-5" aria-hidden="true" />
            Inversiones
          </Link>
        </li>
        <li>
          <button type="button" onClick={openCommandPalette} className={cn(itemBase, "w-full", tone(false))}>
            <Search className="size-5" aria-hidden="true" />
            Buscar
          </button>
        </li>
      </ul>
    </nav>
  )
}
