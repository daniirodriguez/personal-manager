import { Inventory } from "@/components/inventory"

export default function Page() {
  // El AuthGuard (en layout.tsx) ya se encarga de bloquear el acceso a intrusos.
  // Si el código llega hasta aquí, es que el usuario ya está verificado,
  // así que simplemente cargamos el inventario a pantalla completa.
  return (
    <main className="flex flex-col h-screen p-4 md:p-6 bg-background">
      <div className="flex-1 overflow-hidden">
        <Inventory />
      </div>
    </main>
  )
}