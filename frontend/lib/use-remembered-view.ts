"use client"

import { useCallback, useRef, useState } from "react"

/**
 * Lo recordado sirve para mirar, no para editar: mientras llegan los datos actuales
 * la pantalla no admite clics (`waiting` va a `inert`), y así ningún formulario
 * se abre con un valor viejo.
 */
export function useRememberedView(fromMemory: boolean) {
  const [waiting, setWaiting] = useState(fromMemory)
  const pending = useRef(fromMemory)
  /** Al terminar la petición. Devuelve true si lo que se veía era lo recordado. */
  const settle = useCallback(() => {
    const was = pending.current
    pending.current = false
    setWaiting(false)
    return was
  }, [])
  return { waiting, settle }
}
