import type { Metadata } from "next"
import { KeyRound } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export const metadata: Metadata = { title: "Negocio · Cuentas" }

export default function AccountsPage() {
  return (
    <div className="space-y-6">
      <header className="pr-12">
        <h1 className="text-xl font-semibold">Cuentas</h1>
        <p className="mt-1 text-sm text-muted-foreground">Organiza las cuentas que utilizas en las plataformas del negocio.</p>
      </header>
      <Card>
        <CardHeader>
          <KeyRound className="mb-2 size-6 text-muted-foreground" />
          <CardTitle className="text-base">En preparación</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>Aquí podrás organizar tus cuentas por plataforma y país, como Ticketmaster España o Estados Unidos.</p>
          <p>De momento este apartado no permite introducir ni guardar cuentas o contraseñas.</p>
        </CardContent>
      </Card>
    </div>
  )
}
