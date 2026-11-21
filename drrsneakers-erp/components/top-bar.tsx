"use client"

import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { isActive, isBusinessPath, mainItems, openCommandPalette } from "@/components/nav-items"
import { usePill } from "@/lib/use-pill"

/**
 * Barra superior fija (estilo Cadra): marca a la izquierda, apartados en el
 * centro con una píldora deslizante y, a la derecha, la búsqueda y el perfil.
 * En el móvil solo muestra la marca y la búsqueda; la navegación va abajo.
 */
export function TopBar() {
  const pathname = usePathname()
  const { listRef, pillRef } = usePill<HTMLElement, HTMLSpanElement>(pathname)

  const active = (href: string) => (href === "/erp-negocio" ? isBusinessPath(pathname) : isActive(pathname, href))

  return (
    <header className="sticky top-0 z-30 px-3 pt-[max(12px,env(safe-area-inset-top))] sm:px-4 lg:px-6">
      <div
        data-intro="topbar"
        className="glass mx-auto grid h-16 max-w-[1600px] grid-cols-[1fr_auto] items-center gap-4 rounded-[22px] px-3 sm:px-4 lg:grid-cols-[1fr_auto_1fr]"
      >
        <Link href="/" data-intro="item" className="flex items-center gap-3 justify-self-start rounded-full pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Image src="/drr-logo.png" alt="Logo de drrsneakers" width={34} height={34} className="size-[34px] object-contain" priority />
          <span className="hidden flex-col leading-tight sm:flex">
            <span className="font-display text-[15px] font-extrabold text-foreground">drrsneakers</span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Finanzas · Negocio</span>
          </span>
        </Link>

        <nav
          ref={listRef}
          aria-label="Navegación principal"
          className="relative hidden items-center gap-0.5 rounded-full border border-[var(--rim)] bg-background/30 p-1 lg:flex"
        >
          <span ref={pillRef} aria-hidden="true" className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-white/[0.12]" />
          {mainItems.map((item) => {
            const Icon = item.icon
            const on = active(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                data-intro="item"
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative z-10 inline-flex h-9 items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold transition-colors",
                  on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className={cn("size-4", on && "text-primary")} aria-hidden="true" />
                {item.label}
              </Link>
            )
          })}
        </nav>

        <div className="flex items-center gap-2 justify-self-end">
          <button
            type="button"
            data-intro="item"
            onClick={openCommandPalette}
            aria-label="Buscar"
            className="flex h-10 items-center gap-2 rounded-full border border-[var(--rim)] bg-background/30 px-3 text-[13px] text-muted-foreground transition-colors hover:text-foreground sm:px-4"
          >
            <Search className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Buscar</span>
            <kbd className="hidden rounded border border-border px-1.5 font-sans text-[10px] md:inline">Ctrl K</kbd>
          </button>
          <div data-intro="item" className="hidden items-center gap-2 rounded-full border border-[var(--rim)] bg-background/30 py-1 pr-3 pl-1 lg:flex">
            <Image src="/drr-logo.png" alt="" width={30} height={30} className="size-[30px] rounded-full bg-black/40 object-contain p-0.5" />
            <span className="text-[13px] font-semibold text-foreground">Dani R.</span>
          </div>
        </div>
      </div>
    </header>
  )
}
