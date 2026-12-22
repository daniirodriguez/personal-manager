import { supabase } from "@/lib/supabase"
import { fetchProductList } from "@/lib/api"

const BUCKET = "invoices"
const SIGNED_URL_SECONDS = 10 * 60

/**
 * Ruta del archivo dentro del bucket a partir de lo guardado en `facturaUrl`.
 *
 * Las facturas antiguas guardan la URL pública completa
 * (…/storage/v1/object/public/invoices/<ruta>); las nuevas guardan solo la
 * ruta. Cualquier otra cosa (una URL ajena, por ejemplo) se rechaza, para que
 * el visor nunca cargue páginas de fuera de tu bucket.
 */
export function invoicePath(stored: string | null | undefined): string | null {
  if (!stored) return null
  const value = stored.trim()

  const marker = `/storage/v1/object/public/${BUCKET}/`
  const markerAt = value.indexOf(marker)
  if (markerAt >= 0) {
    const path = value.slice(markerAt + marker.length).split(/[?#]/)[0]
    return isSafePath(path) ? decodeURIComponent(path) : null
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null // otra URL
  return isSafePath(value) ? value : null
}

function isSafePath(path: string): boolean {
  return path.length > 0 && !path.startsWith("/") && !path.split("/").includes("..")
}

/**
 * Enlace temporal (10 minutos) para ver una factura. Funciona con el bucket
 * público o privado, y solo para usuarios con sesión y rol (políticas del bucket).
 */
export async function invoiceViewUrl(stored: string | null | undefined): Promise<string> {
  const path = invoicePath(stored)
  if (!path) throw new Error("La factura guardada no es un archivo del almacén de facturas.")

  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS)
  if (error || !data?.signedUrl) {
    throw new Error(error?.message || "No se ha podido generar el enlace de la factura.")
  }
  return data.signedUrl
}

/**
 * Borra el archivo de una factura del almacén. Devuelve false si no se ha
 * podido (por ejemplo, si falta la política de borrado del bucket): el
 * llamador decide si avisar, porque el producto ya no la enlaza.
 */
export async function removeInvoiceFile(stored: string | null | undefined): Promise<boolean> {
  const path = invoicePath(stored)
  if (!path) return false
  const { data, error } = await supabase.storage.from(BUCKET).remove([path])
  return !error && (data?.length ?? 0) > 0
}

/**
 * Borra el archivo de una factura solo si ningún otro producto lo usa (varias
 * fichas pueden compartir la misma factura con «Vincular factura»).
 * Devuelve "in-use" si otro producto lo sigue usando y no se ha borrado.
 */
export async function removeInvoiceFileIfUnused(
  stored: string | null | undefined,
  exceptProductId?: string,
): Promise<"removed" | "in-use" | "failed"> {
  const path = invoicePath(stored)
  if (!path) return "failed"
  try {
    const products = (await fetchProductList()) as { id: string; facturaUrl?: string | null }[]
    if (products.some((p) => p.id !== exceptProductId && invoicePath(p.facturaUrl) === path)) return "in-use"
  } catch {
    // Si no se puede comprobar, mejor no borrar nada.
    return "in-use"
  }
  return (await removeInvoiceFile(path)) ? "removed" : "failed"
}
