import type { Metadata } from "next"
import { InvestmentsPage } from "@/components/money/investments-page"

export const metadata: Metadata = { title: "Inversiones" }

export default function InvestmentsRoute() {
  return <InvestmentsPage />
}
