import type { Metadata } from "next"
import { Inventory } from "@/components/inventory"

export const metadata: Metadata = { title: "ERP · Inventario" }

export default function InventoryPage() {
  return <Inventory />
}
