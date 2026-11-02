"use client"

import { cn } from "@/lib/utils"
import { LayoutDashboard, Package, ChevronDown, Pin, House, Wallet, Store, TrendingUp } from "lucide-react"
import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"

const mainItems = [
  { href: "/", label: "Inicio", icon: House },
  { href: "/finanzas", label: "Finanzas", icon: Wallet },
  { href: "/erp-negocio", label: "ERP Negocio", icon: Store },
  { href: "/inversiones", label: "Inversiones", icon: TrendingUp },
]
const businessItems = [
  { href: "/erp-negocio", label: "Resumen", icon: LayoutDashboard },
  { href: "/erp-negocio/inventario", label: "Inventario", icon: Package },
]

export function Sidebar({ onExpandedChange }: { onExpandedChange?: (expanded: boolean) => void }) {
  const pathname = usePathname()
  const [isPinned, setIsPinned] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const isExpanded = isPinned || isHovered || isFocused
  const isBusiness = pathname === "/erp-negocio" || pathname.startsWith("/erp-negocio/")
  const [businessMenu, setBusinessMenu] = useState<{ pathname: string; open: boolean } | null>(null)
  const businessOpen = businessMenu?.pathname === pathname ? businessMenu.open : isBusiness

  useEffect(() => { onExpandedChange?.(isExpanded) }, [isExpanded, onExpandedChange])

  const labelClasses = cn("whitespace-nowrap transition-opacity duration-150", isExpanded ? "opacity-100" : "sr-only opacity-0")

  const renderLink = (item: typeof mainItems[number], exact = false) => {
    const active = pathname === item.href || (!exact && item.href !== "/" && pathname.startsWith(`${item.href}/`))
    const Icon = item.icon
    return (
      <Link key={item.href} href={item.href} title={item.label} aria-current={active ? "page" : undefined}
        className={cn("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active ? "bg-zinc-800/80 text-zinc-100" : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200")}>
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className={labelClasses}>{item.label}</span>
      </Link>
    )
  }

  return (
    <aside
      onMouseEnter={() => setIsHovered(true)} onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsFocused(false)
      }}
      className={cn("group fixed left-0 top-0 z-20 flex h-dvh shrink-0 flex-col overflow-x-hidden border-r border-white/15 bg-zinc-950/1 text-zinc-300 shadow-xl shadow-black/40 backdrop-blur-xl transition-[width] duration-200 ease-out", isExpanded ? "w-56" : "w-16")}>
      <button type="button" onClick={() => setIsPinned(pinned => !pinned)} aria-pressed={isPinned}
        aria-label={isPinned ? "Liberar barra lateral" : "Fijar barra lateral"}
        title={isPinned ? "Liberar barra lateral" : "Fijar barra lateral"}
        className="flex h-16 shrink-0 items-center gap-3 border-b border-border/50 px-4 text-left hover:bg-zinc-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        <Image src="/drr-logo.png" alt="Logo de drrsneakers" width={32} height={32} className="size-8 shrink-0 object-contain" priority />
        <span className={cn("flex flex-col", labelClasses)}>
          <span className="text-sm font-bold text-zinc-100">drrsneakers</span>
          <span className="text-[10px] uppercase tracking-wider text-zinc-500">Finanzas · Negocio</span>
        </span>
        {isPinned && <Pin className="ml-auto size-3.5 shrink-0 text-zinc-500" />}
      </button>
      <nav aria-label="Navegación principal" className="mt-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-3">
        {mainItems.map(item => item.href === "/erp-negocio" ? (
          <div key={item.href}>
            <button
              type="button"
              title={item.label}
              aria-expanded={businessOpen && isExpanded}
              aria-controls="business-submenu"
              onClick={() => setBusinessMenu({ pathname, open: !businessOpen })}
              className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", isBusiness ? "bg-zinc-800/80 text-zinc-100" : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200")}
            >
              <Store className="size-4 shrink-0" aria-hidden="true" />
              <span className={labelClasses}>{item.label}</span>
              {isExpanded && <ChevronDown aria-hidden="true" className={cn("ml-auto size-4 shrink-0 transition-transform", businessOpen && "rotate-180")} />}
            </button>
            <div id="business-submenu" hidden={!businessOpen || !isExpanded} className="ml-5 mt-1 space-y-1 border-l border-border/50 pl-2" role="group" aria-label="ERP Negocio">
              {businessItems.map(child => renderLink(child, true))}
            </div>
          </div>
        ) : renderLink(item))}
      </nav>
      <div className="flex shrink-0 items-center gap-3 border-t border-border/50 p-4">
        <Image src="/drr-logo.png" alt="" width={32} height={32} className="size-8 shrink-0 object-contain" />
        <span className={cn("text-sm font-semibold text-zinc-200", labelClasses)}>Dani R.</span>
      </div>
    </aside>
  )
}
