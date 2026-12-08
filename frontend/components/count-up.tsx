"use client"

import { useLayoutEffect, useRef } from "react"
import { gsap } from "gsap"
import { prefersReducedMotion } from "@/lib/motion"

// La cuenta desde cero solo se ve la primera vez que aparece en la sesión.
let countedFromZero = false

/**
 * Cifra animada. La primera vez cuenta desde 0; después, si el valor cambia
 * (por ejemplo, al cambiar el periodo), pasa del valor anterior al nuevo.
 */
export function CountUp({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef<number | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const from = shown.current ?? (countedFromZero ? value : 0)
    shown.current = value
    if (prefersReducedMotion() || from === value) {
      el.textContent = format(value)
      return
    }
    const first = !countedFromZero
    countedFromZero = true
    const o = { v: from }
    const tween = gsap.to(o, {
      v: value,
      duration: first ? 1.4 : 0.8,
      ease: "power3.out",
      onUpdate: () => {
        el.textContent = format(o.v)
      },
      onComplete: () => {
        el.textContent = format(value)
      },
    })
    return () => {
      tween.kill()
    }
  }, [value, format])

  return (
    <span ref={ref} className={className}>
      {format(value)}
    </span>
  )
}
