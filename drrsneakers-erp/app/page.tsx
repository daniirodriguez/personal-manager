"use client"

import { useState, useEffect } from "react"
import { Sidebar } from "@/components/sidebar"
import { Dashboard } from "@/components/dashboard"
import { Inventory } from "@/components/inventory"
import { SettingsView } from "@/components/settings-view"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Moon, Sun } from "lucide-react"

type View = "dashboard" | "inventory" | "settings"

export default function Page() {
  const [activeView, setActiveView] = useState<View>("dashboard")
  const [dark, setDark] = useState(true) // Forzamos oscuro por defecto por tu diseño
  const [sidebarPinned, setSidebarPinned] = useState(false)
  const [sidebarExpanded, setSidebarExpanded] = useState(false)

  useEffect(() => {
    document.documentElement.classList.add("dark") // Añade la clase dark inicial
  }, [])

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle("dark", next)
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar
        activeView={activeView}
        onViewChange={setActiveView}
        onPinnedChange={setSidebarPinned}
        onExpandedChange={setSidebarExpanded}
      />

      {/* Main content */}
      <main className={`flex-1 min-w-0 ${sidebarExpanded || sidebarPinned ? "ml-56" : "ml-16"} min-h-screen flex flex-col relative transition-[margin] duration-200 ease-out`}>
        {/* Botón Flotante Modo Oscuro/Claro */}
        <button 
          onClick={toggleTheme} 
          className="absolute top-6 right-6 lg:top-8 lg:right-8 z-10 p-2 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-all"
        >
          {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>

        <ScrollArea className="flex-1 h-screen">
          <div className="w-full p-6 lg:p-8 mt-2">
            {activeView === "dashboard" && <Dashboard />}
            {activeView === "inventory" && <Inventory />}
            {activeView === "settings" && <SettingsView />}
          </div>
        </ScrollArea>
      </main>
    </div>
  )
}
