"use client"

import { useState } from "react"
import { ImageUp } from "lucide-react"
import { FormModal } from "@/components/money/modal"
import { BrandLogo } from "@/components/brand-logo"
import { notify, confirmAction } from "@/components/feedback"
import { removeLogo, uploadLogo, useLogoUrl } from "@/lib/branding"

/** Subir, cambiar o quitar el logo de la app (barra superior, pestaña y facturas). */
export function LogoDialog({ onClose }: { onClose: () => void }) {
  const url = useLogoUrl()
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    if (!file) return notify("Elige una imagen.", "error")
    setBusy(true)
    try {
      await uploadLogo(file)
      notify("Logo guardado.", "success")
      onClose()
    } catch (e) {
      notify(`No se ha guardado el logo.\n${e instanceof Error ? e.message : ""}`, "error")
    } finally {
      setBusy(false)
    }
  }
  const remove = url
    ? async () => {
        if (!(await confirmAction({ title: "Quitar logo", message: "La app y las facturas nuevas saldrán sin tu logo.", confirmLabel: "Quitar", destructive: true }))) return
        setBusy(true)
        try {
          await removeLogo()
          notify("Logo quitado.", "success")
          onClose()
        } catch (e) {
          notify(`No se ha podido quitar.\n${e instanceof Error ? e.message : ""}`, "error")
        } finally {
          setBusy(false)
        }
      }
    : undefined

  return (
    <FormModal title="Logo" onClose={onClose} onSubmit={save} busy={busy} onDelete={remove} submitLabel="Guardar logo">
      <p className="text-sm text-muted-foreground">Sale en la barra superior, en el icono de la pestaña y del móvil y en los PDF de las facturas. Mejor cuadrado, en PNG o JPG.</p>
      <div className="flex items-center gap-4">
        {file ? (
          // eslint-disable-next-line @next/next/no-img-element -- vista previa local
          <img src={URL.createObjectURL(file)} alt="Vista previa" className="size-16 rounded-xl object-contain" />
        ) : (
          <BrandLogo size={64} className="rounded-xl" />
        )}
        <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-sm font-medium hover:bg-accent">
          <ImageUp className="size-4" /> {url || file ? "Cambiar imagen" : "Elegir imagen"}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
      </div>
    </FormModal>
  )
}
