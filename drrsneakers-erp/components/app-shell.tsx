"use client"

import { useState } from "react"
import { Moon, Sun } from "lucide-react"
import { Sidebar } from "@/components/sidebar"

export function AppShell({ children }: { children: React.ReactNode }) {
  const [dark, setDark] = useState(true)
  const [sidebarExpanded, setSidebarExpanded] = useState(false)

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle("dark", next)
  }

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      <Sidebar onExpandedChange={setSidebarExpanded} />
      <main className={`min-h-dvh min-w-0 flex-1 relative transition-[margin] duration-200 ease-out ${sidebarExpanded ? "ml-56" : "ml-16"}`}>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={dark ? "Activar tema claro" : "Activar tema oscuro"}
          className="absolute top-6 right-6 lg:top-8 lg:right-8 z-10 rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>
        <div className="mt-2 w-full min-w-0 p-6 pb-24 lg:p-8 lg:pb-24">{children}</div>
      </main>
    </div>
  )
}
