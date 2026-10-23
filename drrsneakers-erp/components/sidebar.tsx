"use client"

import { cn } from "@/lib/utils"
import { LayoutDashboard, Package, Settings } from "lucide-react"
import Image from "next/image"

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
    <aside className="group flex flex-col w-16 hover:w-56 focus-within:w-56 h-screen bg-zinc-950/1 backdrop-blur-xl border-r border-white/15 shadow-xl shadow-black/40 fixed left-0 top-0 z-20 shrink-0 text-zinc-300 transition-[width] duration-200 ease-out">
      {/* Logo */}
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 h-16 border-b border-border/50">
        <div className="flex items-center justify-center size-8 rounded-md shrink-0 overflow-hidden">
          <Image
            src="/drr-logo.png"
            alt="Logo de drrsneakers"
            width={32}
            height={32}
            className="size-8 object-contain"
            priority
          />
        </div>

        <div className="hidden lg:flex flex-col whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
          <span className="text-sm font-bold text-zinc-100 tracking-tight leading-none">drrsneakers</span>
          <span className="text-[10px] text-zinc-500 mt-1 uppercase tracking-wider font-semibold">ERP · Reventa</span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex flex-col gap-1 p-3 flex-1 mt-2">
        <span className="hidden lg:block text-[10px] font-bold text-zinc-600 uppercase tracking-wider mb-2 px-2 whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">General</span>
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
            <span className="hidden lg:block whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">{label}</span>
          </button>
        ))}
      </nav>

      {/* Perfil (Dani R.) */}
      <div className="p-3 border-t border-border/50 flex items-center gap-3 hover:bg-zinc-800/30 transition-colors cursor-pointer">
        <div className="flex items-center justify-center size-8 rounded-md shrink-0 overflow-hidden">
          <Image
            src="/drr-logo.png"
            alt="Logo de drrsneakers"
            width={32}
            height={32}
            className="size-8 object-contain"
          />
        </div>
        <div className="flex flex-col hidden lg:flex whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
          <span className="text-sm font-semibold text-zinc-200 leading-none">Dani R.</span>
          <span className="text-xs text-zinc-500 mt-1">Administrador</span>
        </div>
      </div>
    </aside>
  )
}
