import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/module-placeholder"

export const metadata: Metadata = { title: "Inversiones" }

export default function InvestmentsPage() {
  return <ModulePlaceholder title="Inversiones" description="Un espacio para seguir tu cartera y su evolución." sections={[
    { title: "Cartera", description: "Posiciones e importes invertidos por activo." },
    { title: "Operaciones", description: "Compras, ventas, aportaciones y dividendos." },
    { title: "Evolución", description: "Seguimiento del valor y rendimiento de tus inversiones." },
  ]} />
}
