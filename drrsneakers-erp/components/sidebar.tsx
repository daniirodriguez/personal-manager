"use client"

import { cn } from "@/lib/utils"
import { Package, KeyRound, ChevronDown, House, Wallet, Store, TrendingUp } from "lucide-react"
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
  { href: "/erp-negocio/inventario", label: "Inventario", icon: Package },
  { href: "/erp-negocio/cuentas", label: "Cuentas", icon: KeyRound },
]

export function Sidebar() {
  const pathname = usePathname()
  const isBusiness = pathname === "/erp-negocio" || pathname.startsWith("/erp-negocio/")

  const labelClasses = "whitespace-nowrap"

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
    <aside className="fixed left-0 top-0 z-20 flex h-dvh w-56 shrink-0 flex-col overflow-x-hidden border-r border-white/15 bg-zinc-950/1 text-zinc-300 shadow-xl shadow-black/40 backdrop-blur-xl">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-border/50 px-4">
        <Image src="/drr-logo.png" alt="Logo de drrsneakers" width={32} height={32} className="size-8 shrink-0 object-contain" priority />
        <span className={cn("flex flex-col", labelClasses)}>
          <span className="text-sm font-bold text-zinc-100">drrsneakers</span>
          <span className="text-[10px] uppercase tracking-wider text-zinc-500">Finanzas · Negocio</span>
        </span>
      </div>
      <nav aria-label="Navegación principal" className="mt-2 flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-3">
        {mainItems.map(item => item.href === "/erp-negocio" ? (
          <div key={item.href}>
            <Link
              href={item.href}
              title="Resumen del negocio"
              aria-current={pathname === item.href ? "page" : undefined}
              className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", isBusiness ? "bg-zinc-800/80 text-zinc-100" : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200")}
            >
              <Store className="size-4 shrink-0" aria-hidden="true" />
              <span className={labelClasses}>{item.label}</span>
              <ChevronDown aria-hidden="true" className={cn("ml-auto size-4 shrink-0 transition-transform", isBusiness && "rotate-180")} />
            </Link>
            <div id="business-submenu" hidden={!isBusiness} className="ml-5 mt-1 space-y-1 border-l border-border/50 pl-2" role="group" aria-label="ERP Negocio">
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
