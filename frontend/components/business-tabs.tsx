"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { businessItems } from "@/components/nav-items"
import { usePill } from "@/lib/use-pill"

/** Pestañas de Negocio (Resumen · Inventario · Cuentas) con una píldora que se desliza hasta la activa. */
export function BusinessTabs() {
  const pathname = usePathname()
  const { listRef, pillRef } = usePill<HTMLDivElement, HTMLSpanElement>(pathname)

  return (
    <div
      ref={listRef}
      role="navigation"
      aria-label="Secciones de Negocio"
      className="glass relative mb-6 grid w-full grid-cols-3 gap-0.5 rounded-full p-1 sm:inline-flex sm:w-auto"
    >
      <span ref={pillRef} aria-hidden="true" className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-white/[0.12]" />
      {businessItems.map((item) => {
        const active = pathname === item.href
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative z-10 inline-flex min-h-9 items-center justify-center gap-2 rounded-full px-3 text-[13px] font-semibold transition-colors sm:px-4",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className={cn("size-4", active && "text-primary")} aria-hidden="true" />
            {item.label}
          </Link>
        )
      })}
    </div>
  )
}
