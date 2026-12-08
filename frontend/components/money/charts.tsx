"use client"

import { useId, useLayoutEffect, useRef } from "react"
import { gsap } from "gsap"
import { prefersReducedMotion } from "@/lib/motion"

/* Gráficos ligeros en SVG con la paleta de la app. Se animan solo al montarse. */

const fmtAxis = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) % 1000 ? 1 : 0).replace(".", ",")} k€` : `${Math.round(v)} €`)

function useDrawOnMount(ref: React.RefObject<SVGSVGElement | null>, deps: unknown[]) {
  const done = useRef(false)
  useLayoutEffect(() => {
    if (done.current || !ref.current || prefersReducedMotion()) return
    done.current = true
    const svg = ref.current
    svg.querySelectorAll<SVGPathElement>("path[data-draw]").forEach((p) => {
      const L = p.getTotalLength()
      gsap.fromTo(p, { strokeDasharray: L, strokeDashoffset: L }, { strokeDashoffset: 0, duration: 1.1, ease: "power2.out" })
    })
    gsap.from(svg.querySelectorAll("[data-grow]"), { scaleY: 0, transformOrigin: "50% 100%", duration: 0.7, stagger: 0.04, ease: "power3.out" })
    gsap.from(svg.querySelectorAll("[data-seg]"), { opacity: 0, duration: 0.6, stagger: 0.08 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

export function LineChart({ values, labels, label, height = 220 }: { values: number[]; labels: string[]; label: string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null)
  const id = useId().replace(/:/g, "")
  useDrawOnMount(ref, [values.length > 0])
  if (values.length < 2) return <p className="py-10 text-center text-sm text-muted-foreground">Aún no hay suficientes datos: la gráfica se irá dibujando día a día.</p>
  const W = 640, H = height, p = { l: 54, r: 10, t: 12, b: 26 }
  const lo = Math.min(...values), hi = Math.max(...values)
  const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.1 || 1
  const min = lo - pad, max = hi + pad
  const x = (i: number) => p.l + (i * (W - p.l - p.r)) / (values.length - 1)
  const y = (v: number) => p.t + (H - p.t - p.b) * (1 - (v - min) / (max - min))
  const path = "M" + values.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" L")
  const step = Math.ceil(labels.length / 8)
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" role="img" aria-label={label}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3fc1bd" stopOpacity="0.35" />
          <stop offset="1" stopColor="#3fc1bd" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 1, 2, 3, 4].map((k) => {
        const v = min + ((max - min) * k) / 4
        return (
          <g key={k}>
            <line x1={p.l} x2={W - p.r} y1={y(v)} y2={y(v)} stroke="rgba(196,219,232,.08)" />
            <text x={p.l - 8} y={y(v) + 3} textAnchor="end" className="fill-muted-foreground text-[10.5px]">{fmtAxis(v)}</text>
          </g>
        )
      })}
      {labels.map((l, i) => (i % step === 0 || i === labels.length - 1) && (
        <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[10.5px]">{l}</text>
      ))}
      <path d={`${path} L${x(values.length - 1)} ${H - p.b} L${p.l} ${H - p.b}Z`} fill={`url(#${id})`} />
      <path data-draw d={path} fill="none" stroke="#3fc1bd" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={4.5} fill="#3fc1bd" stroke="#0f1a22" strokeWidth={2} />
    </svg>
  )
}

export function BarChart({ values, labels, label, highlight }: { values: number[]; labels: string[]; label: string; highlight?: number }) {
  const ref = useRef<SVGSVGElement>(null)
  useDrawOnMount(ref, [true])
  const W = 640, H = 220, p = { l: 50, r: 8, t: 12, b: 26 }
  const max = Math.max(1, ...values.map((v) => Math.abs(v)))
  const hasNeg = values.some((v) => v < 0)
  const zero = hasNeg ? p.t + (H - p.t - p.b) / 2 : H - p.b
  const scale = (hasNeg ? (H - p.t - p.b) / 2 : H - p.t - p.b) / max
  const bw = (W - p.l - p.r) / values.length
  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" role="img" aria-label={label}>
      <line x1={p.l} x2={W - p.r} y1={zero} y2={zero} stroke="rgba(196,219,232,.15)" />
      <text x={p.l - 8} y={p.t + 6} textAnchor="end" className="fill-muted-foreground text-[10.5px]">{fmtAxis(max)}</text>
      {values.map((v, i) => {
        const h = Math.abs(v) * scale
        const xx = p.l + i * bw + bw * 0.2
        return (
          <g key={i}>
            <rect data-grow x={xx} y={v >= 0 ? zero - h : zero} width={bw * 0.6} height={Math.max(h, 0.5)} rx={5}
              fill={v < 0 ? "rgba(248,113,113,.7)" : i === highlight ? "#3fc1bd" : "rgba(63,193,189,.45)"}>
              <title>{`${labels[i]}: ${new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(v)}`}</title>
            </rect>
            <text x={xx + bw * 0.3} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[10.5px]">{labels[i]}</text>
          </g>
        )
      })}
    </svg>
  )
}

export function Donut({ parts, size = 150 }: { parts: { label: string; value: number; color: string }[]; size?: number }) {
  const ref = useRef<SVGSVGElement>(null)
  useDrawOnMount(ref, [true])
  const r = 54, C = 2 * Math.PI * r
  const total = parts.reduce((s, p) => s + Math.max(p.value, 0), 0) || 1
  const segs = parts
    .filter((p) => p.value > 0)
    .reduce<{ p: (typeof parts)[number]; off: number }[]>((acc, p) => {
      const prev = acc[acc.length - 1]
      acc.push({ p, off: prev ? prev.off + (prev.p.value / total) * C : 0 })
      return acc
    }, [])
  return (
    <svg ref={ref} width={size} height={size} viewBox="0 0 150 150" role="img" aria-label="Reparto" className="shrink-0">
      <circle cx={75} cy={75} r={r} fill="none" stroke="rgba(214,236,245,.06)" strokeWidth={16} />
      {segs.map(({ p, off }) => {
        const len = Math.max((p.value / total) * C - 2, 0.5)
        return <circle data-seg key={p.label} cx={75} cy={75} r={r} fill="none" stroke={p.color} strokeWidth={16} strokeLinecap="round" transform="rotate(-90 75 75)" strokeDasharray={`${len} ${C}`} strokeDashoffset={-off} />
      })}
    </svg>
  )
}

export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return <span className="text-muted-foreground">—</span>
  const max = Math.max(...values), min = Math.min(...values)
  const up = values[values.length - 1] >= values[0]
  const d = "M" + values.map((v, i) => `${((i / (values.length - 1)) * 90).toFixed(1)} ${(24 - ((v - min) / (max - min || 1)) * 22).toFixed(1)}`).join(" L")
  return (
    <svg viewBox="0 0 90 26" className="h-[26px] w-[90px]" aria-hidden="true">
      <path d={d} fill="none" stroke={up ? "#4ade80" : "#f87171"} strokeWidth={2} strokeLinecap="round" />
    </svg>
  )
}

export function Legend({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + Math.max(p.value, 0), 0) || 1
  return (
    <div className="grid min-w-[200px] flex-1 gap-1.5 text-[13px]">
      {parts.map((p) => (
        <div key={p.label} className="flex items-center gap-2">
          <i className="size-2.5 shrink-0 rounded-[3px]" style={{ background: p.color }} />
          <span className="truncate">{p.label}</span>
          <b className="ml-auto font-semibold tabular-nums">{new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(p.value)}</b>
          <span className="w-11 text-right text-xs text-muted-foreground tabular-nums">{Math.round((Math.max(p.value, 0) / total) * 100)} %</span>
        </div>
      ))}
    </div>
  )
}
