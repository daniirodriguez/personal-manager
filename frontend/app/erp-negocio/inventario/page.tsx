import { Suspense } from "react"
import type { Metadata } from "next"
import { Inventory } from "@/components/inventory"

export const metadata: Metadata = { title: "Negocio · Inventario" }

export default function InventoryPage() {
  // Suspense: el inventario lee ?abrir= de la URL (búsqueda rápida).
  return (
    <Suspense>
      <Inventory />
    </Suspense>
  )
}
