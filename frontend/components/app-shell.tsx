"use client"

import { useRef } from "react"
import { usePathname } from "next/navigation"
import { gsap } from "gsap"
import { useGSAP } from "@gsap/react"
import { TopBar } from "@/components/top-bar"
import { DynamicFavicon } from "@/components/brand-logo"
import { MobileNav } from "@/components/mobile-nav"
import { FeedbackHost } from "@/components/feedback"
import { MeshBackground } from "@/components/mesh-background"
import { CommandPalette } from "@/components/command-palette"
import { isBusinessPath } from "@/components/nav-items"
import { consumeIntro, prefersReducedMotion } from "@/lib/motion"

gsap.registerPlugin(useGSAP)

/**
 * Estructura común: barra superior fija (en el móvil, compacta) y menú inferior flotante en el móvil.
 * Animaciones: la entrada completa solo al abrir la app; al cambiar de página,
 * un fundido corto del contenido. Las acciones dentro de una página no animan nada aquí.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const rootRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const prevPath = useRef<string | null>(null)

  // Entrada al abrir la app (una vez por sesión).
  useGSAP(
    () => {
      if (!consumeIntro()) return
      const mobile = window.matchMedia("(max-width: 1023px)").matches
      const tl = gsap.timeline()
      tl.fromTo('[data-intro="mesh"]', { opacity: 0 }, { opacity: 1, duration: 1.2, ease: "power2.out" }, 0)
      if (mobile) {
        tl.fromTo('[data-intro="mobile-nav"]', { y: 90, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: "power3.out", clearProps: "transform,opacity" }, 0.1)
      }
      tl.fromTo('[data-intro="topbar"]', { y: -24, opacity: 0 }, { y: 0, opacity: 1, duration: 0.7, ease: "power3.out", clearProps: "transform,opacity" }, 0.05)
        .from('[data-intro="item"]', { y: -14, opacity: 0, duration: 0.45, stagger: 0.06, ease: "power3.out", clearProps: "transform,opacity" }, 0.15)
      tl.from(contentRef.current, { y: 12, opacity: 0, duration: 0.6, ease: "power3.out", clearProps: "transform,opacity" }, 0.15)
    },
    { scope: rootRef },
  )

  // Cambio de página: fundido corto. Entre pestañas de Negocio solo se anima el contenido.
  useGSAP(
    () => {
      const prev = prevPath.current
      prevPath.current = pathname
      if (prev === null || prev === pathname || prefersReducedMotion()) return
      const target =
        isBusinessPath(prev) && isBusinessPath(pathname)
          ? contentRef.current?.querySelector("[data-route-content]")
          : contentRef.current
      if (target) gsap.fromTo(target, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.25, ease: "power2.out", clearProps: "transform,opacity" })
    },
    { dependencies: [pathname] },
  )

  return (
    <div ref={rootRef} data-app-root className="relative isolate min-h-dvh text-foreground">
      <MeshBackground />
      <DynamicFavicon />
      <TopBar />
      <main className="relative min-w-0">
        <div ref={contentRef} className="mx-auto w-full max-w-[1600px] min-w-0 p-4 pb-32 sm:p-6 sm:pb-32 lg:px-8 lg:pt-6 lg:pb-16">
          {children}
        </div>
      </main>
      <MobileNav />
      <CommandPalette />
      <FeedbackHost />
    </div>
  )
}
