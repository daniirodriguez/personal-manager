"use client"

import { useLayoutEffect, useRef } from "react"
import { gsap } from "gsap"
import { prefersReducedMotion } from "@/lib/motion"

/**
 * Píldora que se desliza hasta el enlace activo ([aria-current="page"]) de una lista.
 * La primera vez se coloca sin animar; después se desliza cuando cambia `key`.
 */
export function usePill<L extends HTMLElement, P extends HTMLElement>(key: string) {
  const listRef = useRef<L>(null)
  const pillRef = useRef<P>(null)
  const placed = useRef(false)

  useLayoutEffect(() => {
    const list = listRef.current
    const pill = pillRef.current
    if (!list || !pill) return
    const place = (animate: boolean) => {
      const active = list.querySelector<HTMLElement>('[aria-current="page"]')
      if (!active) {
        gsap.set(pill, { opacity: 0 })
        placed.current = false
        return
      }
      const to = { x: active.offsetLeft, width: active.offsetWidth, opacity: 1 }
      if (!animate || !placed.current || prefersReducedMotion()) gsap.set(pill, to)
      else gsap.to(pill, { ...to, duration: 0.45, ease: "power3.out" })
      placed.current = true
    }
    place(true)
    // Si cambia el tamaño (fuentes cargadas, ventana), se recoloca sin animar.
    const observer = new ResizeObserver(() => place(false))
    observer.observe(list)
    return () => observer.disconnect()
  }, [key])

  return { listRef, pillRef }
}
