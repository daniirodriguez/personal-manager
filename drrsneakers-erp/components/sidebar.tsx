"use client"

import { cn } from "@/lib/utils"
import { LayoutDashboard, Package, Settings, Pin } from "lucide-react"
import { useEffect, useState } from "react"
import Image from "next/image"

type View = "dashboard" | "inventory" | "settings"

interface SidebarProps {
  activeView: View
  onViewChange: (view: View) => void
  onPinnedChange?: (pinned: boolean) => void
  onExpandedChange?: (expanded: boolean) => void
}

const navItems = [
  { id: "dashboard" as View, label: "Dashboard", icon: LayoutDashboard },
  { id: "inventory" as View, label: "Inventario", icon: Package },
  { id: "settings" as View, label: "Configuración", icon: Settings },
]

export function Sidebar({ activeView, onViewChange, onPinnedChange, onExpandedChange }: SidebarProps) {
  const [isPinned, setIsPinned] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const isExpanded = isPinned || isHovered
  const expandedClasses = isExpanded ? "w-56" : "w-16"
  useEffect(() => {
    onPinnedChange?.(isPinned)
  }, [isPinned, onPinnedChange])

  const handleMouseEnter = () => {
    setIsHovered(true)
    onExpandedChange?.(true)
  }

  const handleMouseLeave = () => {
    setIsHovered(false)
    onExpandedChange?.(isPinned)
  }

  const handleFocus = () => onExpandedChange?.(true)
  const handleBlur = (event: React.FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      onExpandedChange?.(isPinned || isHovered)
    }
  }

  const revealClasses = isExpanded ? "opacity-100" : "opacity-0"

  return (
    <aside onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave} onFocus={handleFocus} onBlur={handleBlur} className={cn("group flex flex-col h-screen bg-zinc-950/1 backdrop-blur-xl border-r border-white/15 shadow-xl shadow-black/40 fixed left-0 top-0 z-20 shrink-0 text-zinc-300 transition-[width] duration-200 ease-out", expandedClasses)}>
      {/* Logo: pulsa para fijar o liberar el menú */}
      <button
        type="button"
        onClick={() => {
          setIsPinned((pinned) => {
            const nextPinned = !pinned
            onPinnedChange?.(nextPinned)
            onExpandedChange?.(nextPinned || isHovered)
            return nextPinned
          })
        }}
        aria-pressed={isPinned}
        aria-label={isPinned ? "Liberar barra lateral" : "Fijar barra lateral"}
        title={isPinned ? "Barra lateral fijada. Pulsa para liberar" : "Pulsa para fijar la barra lateral"}
        className={cn("flex items-center gap-3 px-4 h-16 border-b border-border/50 w-full text-left transition-colors hover:bg-zinc-800/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", isPinned && "bg-zinc-800/30")}
      >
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

        <div className={cn("hidden lg:flex flex-col whitespace-nowrap transition-opacity duration-150", revealClasses)}>
          <span className="text-sm font-bold text-zinc-100 tracking-tight leading-none">drrsneakers</span>
          <span className="text-[10px] text-zinc-500 mt-1 uppercase tracking-wider font-semibold">ERP · Reventa</span>
        </div>
        <Pin className={cn("ml-auto size-3.5 shrink-0 text-zinc-500 transition-opacity", isPinned ? "opacity-100" : "opacity-0 group-hover:opacity-60")} />
      </button>

      {/* Nav */}
      <nav className="flex flex-col gap-1 p-3 flex-1 mt-2">
        <span className={cn("hidden lg:block text-[10px] font-bold text-zinc-600 uppercase tracking-wider mb-2 px-2 whitespace-nowrap transition-opacity duration-150", revealClasses)}>General</span>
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
            <span className={cn("hidden lg:block whitespace-nowrap transition-opacity duration-150", revealClasses)}>{label}</span>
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
        <div className={cn("flex-col hidden lg:flex whitespace-nowrap transition-opacity duration-150", revealClasses)}>
          <span className="text-sm font-semibold text-zinc-200 leading-none">Dani R.</span>
          <span className="text-xs text-zinc-500 mt-1">Administrador</span>
        </div>
      </div>
    </aside>
  )
}
