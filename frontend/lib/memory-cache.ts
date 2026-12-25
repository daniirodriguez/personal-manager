import { supabase } from "@/lib/supabase"

/*
 * Últimos datos recibidos del servidor, para pintar una pantalla al instante
 * mientras se vuelven a pedir. Siempre se vuelven a pedir: esto nunca sustituye
 * a la petición.
 *
 * - Vive solo en la memoria de esta pestaña: al recargar o cerrar, desaparece.
 * - Caduca a los 10 minutos, y entero en cuanto se guarda, cambia o borra algo.
 * - Se vacía al cerrar sesión o cambiar de usuario: nunca se comparte.
 */
const MAX_AGE_MS = 10 * 60 * 1000

const store = new Map<string, { data: unknown; at: number }>()
let generation = 0
let userId: string | null = null

/** Olvida todo, incluidas las respuestas que aún estén en camino. */
export function forgetAll() {
  generation++
  store.clear()
}

supabase.auth.onAuthStateChange((_event, session) => {
  const next = session?.user?.id ?? null
  if (next !== userId) {
    userId = next
    forgetAll()
  }
})

/** Lo último recibido para esa clave, o null. No se debe modificar. */
export function peek<T>(key: string): T | null {
  const hit = store.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > MAX_AGE_MS) {
    store.delete(key)
    return null
  }
  return hit.data as T
}

/** Guarda datos que ya se sabe que son los actuales. */
export function remember(key: string, data: unknown) {
  store.set(key, { data, at: Date.now() })
}

/** Pide los datos y los recuerda, salvo que entretanto se haya cambiado algo o de usuario. */
export async function loadAndRemember<T>(key: string, load: () => Promise<T>): Promise<T> {
  const started = generation
  const data = await load()
  if (started === generation) remember(key, data)
  return data
}

/** true si los datos son idénticos: sirve para no repintar cuando nada ha cambiado. */
export function sameData(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}
