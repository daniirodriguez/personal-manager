"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ImageUp, LogOut, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { isActive, isBusinessPath, mainItems, openCommandPalette } from "@/components/nav-items"
import { usePill } from "@/lib/use-pill"
import { supabase } from "@/lib/supabase"
import { useUserRole } from "@/components/auth-guard"
import { BrandLogo } from "@/components/brand-logo"
import { LogoDialog } from "@/components/logo-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/**
 * Barra superior fija (estilo Cadra): marca a la izquierda, apartados en el
 * centro con una píldora deslizante y, a la derecha, la búsqueda y el perfil.
 * En el móvil solo muestra la marca y la búsqueda; la navegación va abajo.
 */
export function TopBar() {
  const pathname = usePathname()
  const { listRef, pillRef } = usePill<HTMLElement, HTMLSpanElement>(pathname)
  const role = useUserRole()
  const isAdmin = role === "admin"
  const [logoOpen, setLogoOpen] = useState(false)

  const active = (href: string) => (href === "/erp-negocio" ? isBusinessPath(pathname) : isActive(pathname, href))

  return (
    <header className="sticky top-0 z-30 px-3 pt-[max(12px,env(safe-area-inset-top))] sm:px-4 lg:px-6">
      <div
        data-intro="topbar"
        className="glass mx-auto grid h-16 max-w-[1600px] grid-cols-[1fr_auto] items-center gap-4 rounded-[22px] px-3 sm:px-4 lg:grid-cols-[1fr_auto_1fr]"
      >
        <Link href="/" data-intro="item" className="flex items-center gap-3 justify-self-start rounded-full pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <BrandLogo size={34} />
          <span className="hidden flex-col leading-tight sm:flex">
            <span className="font-display text-[15px] font-extrabold text-foreground">drrsneakers</span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Finanzas · Negocio</span>
          </span>
          <span
            title={isAdmin ? "Sesión de administrador" : "Sesión de invitado (solo lectura)"}
            className={cn(
              "rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
              isAdmin ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground",
            )}
          >
            {isAdmin ? "Admin" : "Invitado"}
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
          <DropdownMenu>
            <DropdownMenuTrigger
              data-intro="item"
              aria-label="Perfil y cerrar sesión"
              className="flex items-center gap-2 rounded-full border border-[var(--rim)] bg-background/30 p-1 transition-colors hover:border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:pr-3"
            >
              <BrandLogo size={30} className="rounded-full bg-black/40 p-0.5" />
              <span className="hidden text-[13px] font-semibold text-foreground lg:inline">Dani R.</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48 rounded-2xl">
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                {isAdmin ? "Administrador" : "Invitado (solo lectura)"}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {isAdmin && (
                <DropdownMenuItem onSelect={() => setLogoOpen(true)}>
                  <ImageUp className="size-4" aria-hidden="true" />
                  Logo
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => void supabase.auth.signOut()} className="text-red-400 focus:text-red-300">
                <LogOut className="size-4" aria-hidden="true" />
                Cerrar sesión
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {logoOpen && <LogoDialog onClose={() => setLogoOpen(false)} />}
    </header>
  )
}
