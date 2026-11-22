import type { Metadata } from "next"
import { FinancePage } from "@/components/money/finance-page"

export const metadata: Metadata = { title: "Finanzas" }

export default function FinanceRoute() {
  return <FinancePage />
}
