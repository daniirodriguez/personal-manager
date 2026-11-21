import type { Metadata } from "next"
import { AccountsPage } from "@/components/accounts/accounts-page"

export const metadata: Metadata = { title: "Negocio · Cuentas" }

export default function AccountsRoute() {
  return <AccountsPage />
}
