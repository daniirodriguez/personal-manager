export type ItemStatus = "DISPONIBLE" | "RESERVA" | "ENVIO" | "PENDIENTE" | "VENDIDO" | "DEVOLUCION"

export interface InventoryItem {
  id: string; name: string; brand: string; category: string; sku: string; size: string;
  supplier: string; purchaseDate: string; basePurchasePrice: number; extraCosts: number;
  totalCost: number; paid: boolean; status: ItemStatus; salePrice: number | null;
  salePlatform: string | null; saleDate: string | null; profit: number | null; roi: number | null;
}

export const inventoryData: InventoryItem[] = []

export const monthlyProfitData = [
  { month: "Ene", profit: 400 }, { month: "Feb", profit: 600 }, { month: "Mar", profit: 500 },
  { month: "Abr", profit: 900 }, { month: "May", profit: 1200 }, { month: "Jun", profit: 700 }
]

export const stockDistributionData = [
  { name: "Disponible", value: 2, color: "#a1a1aa" }, { name: "Reserva", value: 2, color: "#c084fc" },
  { name: "Envío", value: 2, color: "#fb923c" }, { name: "Pendiente", value: 2, color: "#facc15" },
  { name: "Vendido", value: 4, color: "#4ade80" }
]

export const movementsData = [
  { id: "1", description: "Travis Scott x AJ1 Low Mocha", type: "sale", date: "2026-06-12", amount: 890 },
  { id: "2", description: "Nike Air Max 1 '86 OG", type: "sale", date: "2026-06-12", amount: 260 },
  { id: "3", description: "Corteiz Alcatraz Cargos", type: "purchase", date: "2026-06-08", amount: -230 }
]