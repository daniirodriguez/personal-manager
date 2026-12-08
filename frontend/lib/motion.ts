/** true si el usuario ha pedido reducir el movimiento: entonces no se anima nada. */
export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

/** La animación de entrada completa se ve una sola vez por sesión (al abrir la app). */
export function consumeIntro(): boolean {
  if (typeof window === "undefined" || prefersReducedMotion()) return false
  try {
    if (sessionStorage.getItem("intro-shown")) return false
    sessionStorage.setItem("intro-shown", "1")
  } catch {
    // sin almacenamiento: se muestra igualmente
  }
  return true
}
