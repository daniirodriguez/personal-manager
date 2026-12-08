import type { Metadata } from "next"
import { Dashboard } from "@/components/dashboard"

export const metadata: Metadata = { title: "Negocio · Resumen" }

export default function BusinessPage() {
  return <Dashboard />
}
