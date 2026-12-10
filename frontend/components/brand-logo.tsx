"use client"

import { useEffect } from "react"
import { cn } from "@/lib/utils"
import { useLogoUrl } from "@/lib/branding"

/** Logo subido desde la web o, si no hay, una marca neutra con la inicial. */
export function BrandLogo({ size, className }: { size: number; className?: string }) {
  const url = useLogoUrl()
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- viene del backend, sin optimizar
    return <img src={url} alt="Logo" width={size} height={size} className={cn("object-contain", className)} style={{ width: size, height: size }} />
  }
  return (
    <span
      aria-hidden="true"
      className={cn("grid place-items-center rounded-[10px] bg-primary/15 font-display font-extrabold text-primary", className)}
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      P
    </span>
  )
}

/** Usa el logo subido como icono de la pestaña y del iPhone (si lo hay). */
export function DynamicFavicon() {
  const url = useLogoUrl()
  useEffect(() => {
    if (!url) return
    const links: HTMLLinkElement[] = []
    for (const rel of ["icon", "apple-touch-icon"]) {
      const link = document.createElement("link")
      link.rel = rel
      link.href = url
      link.dataset.brand = "logo"
      document.head.appendChild(link)
      links.push(link)
    }
    return () => links.forEach((l) => l.remove())
  }, [url])
  return null
}
