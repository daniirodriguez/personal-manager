import { supabase } from "@/lib/supabase"
import { forgetAll, loadAndRemember, noteUser } from "@/lib/memory-cache"

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL ?? "").replace(/\/+$/, "")

/**
 * `fetch` contra el backend, añadiendo el token de la sesión actual.
 * El backend rechaza cualquier petición sin token válido (401) o sin rol (403).
 *
 * Uso: apiFetch("/products"), apiFetch(`/products/${id}`, { method: "DELETE" })
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  // getSession() renueva el token por su cuenta si está a punto de caducar.
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  noteUser(data.session?.user?.id ?? null)

  const headers = new Headers(init.headers)
  if (token) headers.set("Authorization", `Bearer ${token}`)

  const isRead = !init.method || init.method.toUpperCase() === "GET"
  if (isRead) return fetch(`${BACKEND_URL}${path}`, { ...init, headers })

  // Al escribir, lo recordado deja de valer: antes (por lo que esté en camino) y después.
  forgetAll()
  try {
    return await fetch(`${BACKEND_URL}${path}`, { ...init, headers })
  } finally {
    forgetAll()
  }
}

/** Mensaje para mostrar al usuario cuando el backend responde con un error. */
export function describeApiError(status: number): string {
  if (status === 401) {
    return "El servidor no reconoce tu sesión. Cierra sesión y vuelve a entrar."
  }
  if (status === 403) {
    return "Tu cuenta no tiene permiso para esta operación."
  }
  return `El servidor respondió con un error (${status}).`
}

export class ApiResponseError extends Error {
  constructor(public readonly status: number) {
    super(describeApiError(status))
    this.name = "ApiResponseError"
  }
}

/** Mensaje para cualquier fallo de una llamada: error del servidor o de red. */
export function describeFetchFailure(error: unknown): string {
  if (error instanceof ApiResponseError) return error.message
  return "No se pudo conectar con el servidor. Si lleva un rato sin usarse puede tardar hasta un minuto en arrancar: vuelve a intentarlo."
}

/** Clave de la lista de productos en memory-cache. */
export const PRODUCTS_KEY = "/products"

/** Carga la lista de productos. Lanza un error si la respuesta no es válida. */
export function fetchProductList(): Promise<unknown[]> {
  return loadAndRemember(PRODUCTS_KEY, async () => {
    const res = await apiFetch("/products")
    if (!res.ok) throw new ApiResponseError(res.status)
    const data: unknown = await res.json()
    if (!Array.isArray(data)) throw new Error("La API no devolvió una lista de productos")
    return data
  })
}
