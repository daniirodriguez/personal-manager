import Link from "next/link"
import { ArrowUpRight, Store, TrendingUp, Wallet } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

const modules = [
  { href: "/finanzas", title: "Finanzas personales", icon: Wallet, status: "En preparación", description: "Ingresos, gastos, presupuestos y objetivos de ahorro." },
  { href: "/erp-negocio", title: "Negocio", icon: Store, status: "Disponible", description: "Resumen, inventario, facturas y cuentas del negocio." },
  { href: "/inversiones", title: "Inversiones", icon: TrendingUp, status: "En preparación", description: "Cartera, operaciones y evolución de tus inversiones." },
]

export default function HomePage() {
  return (
    <div className="space-y-6">
      <header className="pr-12">
        <h1 className="text-xl font-semibold">Inicio</h1>
        <p className="mt-1 text-sm text-muted-foreground">Tu espacio para gestionar finanzas personales, negocio e inversiones.</p>
      </header>
      <div className="grid gap-4 lg:grid-cols-3">
        {modules.map(({ href, title, icon: Icon, status, description }) => (
          <Link key={href} href={href} className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full transition-colors hover:border-foreground/30">
              <CardHeader>
                <div className="mb-3 flex items-center justify-between text-muted-foreground"><Icon className="size-5" /><ArrowUpRight className="size-4" /></div>
                <CardTitle className="text-base">{title}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">{description}</p>
                <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${status === "Disponible" ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground"}`}>{status}</span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Resumen general</CardTitle></CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Aquí prepararemos los paneles de saldos, gastos y patrimonio para enero de 2027.
          Mientras tanto, puedes consultar los datos actuales en el resumen del negocio.
        </CardContent>
      </Card>
    </div>
  )
}
