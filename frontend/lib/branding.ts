"use client"

import { useSyncExternalStore } from "react"
import { apiFetch, describeApiError } from "@/lib/api"

/*
 * Logo de la app. No está en el código: se sube desde la web (menú del perfil ›
 * Logo) y lo guarda el backend. Si no hay ninguno, la app usa una marca neutra.
 */

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL ?? "").replace(/\/+$/, "")
const MAX_SIDE = 512
const MAX_BYTES = 512 * 1024

type Info = { logo: { mime: string; updatedAt: string } | null }

// Estado compartido por toda la app: la URL del logo (con su versión) o null.
let logoUrl: string | null = null
let loaded = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

const urlFor = (info: Info) =>
  info.logo ? `${BACKEND_URL}/branding/logo?v=${encodeURIComponent(info.logo.updatedAt)}` : null

let pending: Promise<void> | null = null
/** Pregunta al backend si hay logo. Es público: funciona también en la pantalla de acceso. */
export function refreshLogo(): Promise<void> {
  pending ??= fetch(`${BACKEND_URL}/branding`)
    .then((res) => (res.ok ? (res.json() as Promise<Info>) : { logo: null }))
    .then((info) => {
      logoUrl = urlFor(info)
    })
    .catch(() => {
      logoUrl = null
    })
    .finally(() => {
      loaded = true
      pending = null
      emit()
    })
  return pending
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!loaded) void refreshLogo()
  return () => listeners.delete(listener)
}

/** URL del logo subido, o null si no hay (o aún no se sabe). */
export function useLogoUrl(): string | null {
  return useSyncExternalStore(subscribe, () => logoUrl, () => null)
}

/** Bytes del logo para meterlo en los PDF de las facturas. */
export async function loadLogoBytes(): Promise<{ bytes: Uint8Array; type: "png" | "jpg" } | undefined> {
  if (!loaded) await refreshLogo()
  if (!logoUrl) return undefined
  try {
    const res = await fetch(logoUrl)
    if (!res.ok) return undefined
    const type = res.headers.get("content-type")?.includes("png") ? "png" : "jpg"
    return { bytes: new Uint8Array(await res.arrayBuffer()), type }
  } catch {
    return undefined
  }
}

/** Reduce la imagen a 512 px como mucho y la devuelve en PNG (o JPEG si el PNG pesa demasiado). */
async function prepareImage(file: File): Promise<{ mime: "image/png" | "image/jpeg"; blob: Blob }> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Usa una imagen PNG, JPG o WebP.")
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const toBlob = (mime: string, q?: number) =>
    new Promise<Blob>((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error("No se ha podido leer la imagen."))), mime, q))
  const png = await toBlob("image/png")
  if (png.size <= MAX_BYTES) return { mime: "image/png", blob: png }
  const jpg = await toBlob("image/jpeg", 0.9)
  if (jpg.size <= MAX_BYTES) return { mime: "image/jpeg", blob: jpg }
  throw new Error("La imagen es demasiado pesada incluso reducida. Prueba con otra más sencilla.")
}

const toBase64 = (blob: Blob) =>
  new Promise<string>((ok, ko) => {
    const r = new FileReader()
    r.onload = () => ok(String(r.result).split(",")[1] ?? "")
    r.onerror = () => ko(new Error("No se ha podido leer la imagen."))
    r.readAsDataURL(blob)
  })

async function check(res: Response) {
  if (res.ok) return
  let msg = describeApiError(res.status)
  try {
    const body = (await res.json()) as { message?: string | string[] }
    if (body.message && res.status !== 401) msg = Array.isArray(body.message) ? body.message.join(" ") : body.message
  } catch {
    // sin cuerpo
  }
  throw new Error(msg)
}

/** Sube (o sustituye) el logo. Solo el administrador. */
export async function uploadLogo(file: File) {
  const { mime, blob } = await prepareImage(file)
  const res = await apiFetch("/branding/logo", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mime, data: await toBase64(blob) }),
  })
  await check(res)
  logoUrl = urlFor((await res.json()) as Info)
  loaded = true
  emit()
}

/** Quita el logo: la app vuelve a la marca neutra. */
export async function removeLogo() {
  await check(await apiFetch("/branding/logo", { method: "DELETE" }))
  logoUrl = null
  loaded = true
  emit()
}
