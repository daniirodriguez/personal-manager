import type { Metadata } from "next"
import { ModulePlaceholder } from "@/components/module-placeholder"

export const metadata: Metadata = { title: "Finanzas personales" }

export default function FinancePage() {
  return <ModulePlaceholder title="Finanzas personales" description="Tu dinero y tus objetivos, en un mismo lugar." sections={[
    { title: "Movimientos", description: "Ingresos, gastos y transferencias entre tus cuentas." },
    { title: "Presupuestos", description: "Límites de gasto por categoría y seguimiento mensual." },
    { title: "Cuentas y ahorro", description: "Saldos y objetivos de ahorro personales." },
  ]} />
}
