import { ItemStatus } from "@/lib/data"

export const statusConfig: Record<
  ItemStatus,
  { bg: string; text: string; border: string }
> = {
  DISPONIBLE: {
    bg: "rgba(113,113,122,0.12)",
    text: "#52525b",
    border: "rgba(113,113,122,0.25)",
  },
  RESERVA: {
    bg: "rgba(168,85,247,0.12)",
    text: "#9333ea",
    border: "rgba(168,85,247,0.3)",
  },
  ENVIO: {
    bg: "rgba(249,115,22,0.12)",
    text: "#ea580c",
    border: "rgba(249,115,22,0.3)",
  },
  PENDIENTE: {
    bg: "rgba(234,179,8,0.12)",
    text: "#ca8a04",
    border: "rgba(234,179,8,0.3)",
  },
  VENDIDO: {
    bg: "rgba(34,197,94,0.12)",
    text: "#16a34a",
    border: "rgba(34,197,94,0.3)",
  },
  DEVOLUCION: {
    bg: "rgba(239,68,68,0.12)",
    text: "#dc2626",
    border: "rgba(239,68,68,0.3)",
  },
}

interface StatusBadgeProps {
  status: ItemStatus
}

export function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { label: string; dotColor: string; bgClass: string }> = {
    DISPONIBLE: { 
      label: "Disponible", 
      dotColor: "bg-zinc-400", 
      bgClass: "bg-zinc-500/10 text-zinc-300 border-zinc-500/20" 
    },
    RESERVA: { 
      label: "Reserva", 
      dotColor: "bg-purple-400", 
      bgClass: "bg-purple-500/10 text-purple-300 border-purple-500/20" 
    },
    ENVIO: { 
      label: "Envío", 
      dotColor: "bg-orange-400", 
      bgClass: "bg-orange-500/10 text-orange-300 border-orange-500/20" 
    },
    PENDIENTE: { 
      label: "Pendiente", 
      dotColor: "bg-yellow-400", 
      bgClass: "bg-yellow-500/10 text-yellow-300 border-yellow-500/20" 
    },
    VENDIDO: { 
      label: "Vendido", 
      dotColor: "bg-emerald-400", 
      bgClass: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20" 
    },
    DEVOLUCION: { 
      label: "Devolución", 
      dotColor: "bg-red-400", 
      bgClass: "bg-red-500/10 text-red-300 border-red-500/20" 
    },
  }

  const current = config[status?.toUpperCase()] || { 
    label: status, 
    dotColor: "bg-zinc-400", 
    bgClass: "bg-zinc-500/10 text-zinc-300 border-zinc-500/20" 
  }

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${current.bgClass}`}>
      <span className={`size-1.5 rounded-full ${current.dotColor}`} />
      {current.label}
    </span>
  )
}