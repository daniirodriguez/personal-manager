"use client"

import { cn } from "@/lib/utils"
import { LayoutDashboard, Package, Settings } from "lucide-react"

type View = "dashboard" | "inventory" | "settings"

interface SidebarProps {
  activeView: View
  onViewChange: (view: View) => void
}

const navItems = [
  { id: "dashboard" as View, label: "Dashboard", icon: LayoutDashboard },
  { id: "inventory" as View, label: "Inventario", icon: Package },
  { id: "settings" as View, label: "Configuración", icon: Settings },
]

export function Sidebar({ activeView, onViewChange }: SidebarProps) {
  return (
    <aside className="flex flex-col w-16 lg:w-56 h-screen bg-[#111111] border-r border-border fixed left-0 top-0 z-20 shrink-0 text-zinc-300">
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 h-16 border-b border-border/50">
        <div className="flex items-center justify-center size-8 bg-zinc-100 rounded-md shrink-0">
          <span className="text-[#111111] text-xs font-black tracking-tighter select-none">drr</span>
        </div>
        <div className="hidden lg:flex flex-col">
          <span className="text-sm font-bold text-zinc-100 tracking-tight leading-none">drrsneakers</span>
          <span className="text-[10px] text-zinc-500 mt-1 uppercase tracking-wider font-semibold">ERP · Reventa</span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex flex-col gap-1 p-3 flex-1 mt-2">
        <span className="hidden lg:block text-[10px] font-bold text-zinc-600 uppercase tracking-wider mb-2 px-2">General</span>
        {navItems.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onViewChange(id)}
            className={cn(
              "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all w-full text-left",
              activeView === id
                ? "bg-zinc-800/80 text-zinc-100"
                : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200"
            )}
          >
            <Icon className="size-4 shrink-0" />
            <span className="hidden lg:block">{label}</span>
          </button>
        ))}
      </nav>

      {/* Perfil (Dani R.) */}
      <div className="p-4 border-t border-border/50 flex items-center gap-3 hover:bg-zinc-800/30 transition-colors cursor-pointer">
        <div className="flex items-center justify-center size-9 bg-zinc-800 text-zinc-300 rounded-full shrink-0 border border-zinc-700">
          <span className="text-xs font-bold">DR</span>
        </div>
        <div className="flex flex-col hidden lg:flex">
          <span className="text-sm font-semibold text-zinc-200 leading-none">Dani R.</span>
          <span className="text-xs text-zinc-500 mt-1">Administrador</span>
        </div>
      </div>
    </aside>
  )
}