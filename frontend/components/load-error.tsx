import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"

/** Aviso visible cuando no se han podido cargar los datos del servidor. */
export function LoadError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
    >
      <AlertTriangle className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">
        <strong className="font-semibold">No se han podido cargar los datos.</strong> {message} Lo que ves
        en pantalla no refleja tu inventario real.
      </span>
      {onRetry && (
        <Button size="sm" variant="outline" className="h-8 bg-background text-foreground" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  )
}
