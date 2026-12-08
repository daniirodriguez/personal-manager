import { House, KeyRound, LayoutGrid, Package, Store, TrendingUp, Wallet } from "lucide-react"

/** Apartados principales (barra lateral del ordenador). */
export const mainItems = [
  { href: "/", label: "Inicio", icon: House },
  { href: "/finanzas", label: "Finanzas", icon: Wallet },
  { href: "/erp-negocio", label: "Negocio", icon: Store },
  { href: "/inversiones", label: "Inversiones", icon: TrendingUp },
]

/** Pestañas dentro de Negocio: barra lateral, pestañas de arriba y menú del móvil. */
export const businessItems = [
  { href: "/erp-negocio", label: "Resumen", icon: LayoutGrid },
  { href: "/erp-negocio/inventario", label: "Inventario", icon: Package },
  { href: "/erp-negocio/cuentas", label: "Cuentas", icon: KeyRound },
]

export const isBusinessPath = (pathname: string) =>
  pathname === "/erp-negocio" || pathname.startsWith("/erp-negocio/")

export function isActive(pathname: string, href: string, exact = false) {
  if (pathname === href) return true
  return !exact && href !== "/" && pathname.startsWith(`${href}/`)
}

/** Abre la búsqueda rápida (la escucha CommandPalette). */
export const openCommandPalette = () => window.dispatchEvent(new Event("open-command-palette"))
