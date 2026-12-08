"use client"

import { useRef } from "react"
import { gsap } from "gsap"
import { useGSAP } from "@gsap/react"
import { prefersReducedMotion } from "@/lib/motion"

/** Fondo con tres manchas de color difuminadas que se mueven muy despacio. */
export function MeshBackground() {
  const root = useRef<HTMLDivElement>(null)

  useGSAP(
    () => {
      if (prefersReducedMotion()) return
      gsap.utils.toArray<HTMLElement>("i", root.current).forEach((el, i) => {
        gsap.to(el, {
          x: [60, -50, 40][i],
          y: [40, -60, 50][i],
          scale: [1.08, 0.94, 1.1][i],
          duration: 14 + i * 4,
          ease: "sine.inOut",
          yoyo: true,
          repeat: -1,
        })
      })
    },
    { scope: root },
  )

  return (
    <div ref={root} data-intro="mesh" aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <i className="absolute -top-40 -left-36 size-[520px] rounded-full bg-[#1f6f78] opacity-50 blur-[70px] will-change-transform" />
      <i className="absolute top-44 -right-32 size-[460px] rounded-full bg-[#1d4766] opacity-50 blur-[70px] will-change-transform" />
      <i className="absolute -bottom-56 left-[35%] size-[420px] rounded-full bg-[#2a8c86] opacity-30 blur-[70px] will-change-transform" />
    </div>
  )
}
