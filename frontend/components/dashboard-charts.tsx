// @ts-nocheck
"use client"

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, XAxis, YAxis } from "recharts"
import { ChartConfig, ChartContainer } from "@/components/ui/chart"

/* Gráficos del Resumen. Van en su propio archivo porque recharts pesa mucho: se descarga aparte. */

const barChartConfig = {
  profit: { label: "Beneficio", color: "#22c55e" },
} satisfies ChartConfig

// --- AQUÍ ESTÁ LA MAGIA PARA EL GRÁFICO ---
// Creamos una etiqueta personalizada para el eje X
const CustomXAxisTick = ({ x, y, payload, data }: any) => {
  const mesData = data.find((item: any) => item.month === payload.value)
  const valor = mesData && Number.isFinite(mesData.profit)
    ? Number(mesData.profit).toFixed(2)
    : "0.00"
  const hasNetProfit = mesData?.netProfit !== null && mesData?.netProfit !== undefined && Number.isFinite(Number(mesData.netProfit))

  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={0} dy={14} textAnchor="middle" fill="var(--color-muted-foreground)" fontSize={12}>
        {payload.value}
      </text>
      <text x={0} y={0} dy={30} textAnchor="middle" fill="var(--color-foreground)" fontSize={11} fontWeight="600">
        {valor} €
      </text>
      {hasNetProfit && (
        <text x={0} y={0} dy={44} textAnchor="middle" fill="var(--color-muted-foreground)" fontSize={10} fontStyle="italic" fontWeight="300">
          Neto: {Number(mesData.netProfit).toFixed(2)} €
        </text>
      )}
    </g>
  )
}

export function MonthlyProfitChart({ data }) {
  return (
    <ChartContainer config={barChartConfig} className="h-64 w-full">
      <BarChart data={data} barSize={32}>
        <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="3 3" opacity={0.5} />
        {/* Aquí hemos enlazado nuestra etiqueta personalizada */}
        {/* Hemos añadido height={60} y quitado el dy={10} */}
        <XAxis 
          dataKey="month" 
          axisLine={false} 
          tickLine={false} 
          tick={<CustomXAxisTick data={data} />} 
          height={72}
        />
        <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }} tickFormatter={(v) => `${v} €`} dx={-10} />
        {/* La línea del ChartTooltip que abría el recuadro negro ha sido eliminada */}
        <Bar dataKey="profit" fill="var(--color-profit)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartContainer>
  )
}

export function StockChart({ data }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={2} dataKey="value" stroke="none">
          {data.map((entry) => (
            <Cell key={entry.name} fill={entry.color} />
          ))}
        </Pie>
      </PieChart>
    </ResponsiveContainer>
  )
}
