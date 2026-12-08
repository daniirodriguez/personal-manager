const MADRID_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Madrid",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

/**
 * Fecha de hoy en Madrid como "AAAA-MM-DD", para los campos <input type="date">.
 *
 * `new Date().toISOString()` da la fecha en UTC: entre las 00:00 y las 01:00
 * (02:00 en verano) de Madrid devuelve todavía el día anterior.
 */
export function todayInMadrid(now: Date = new Date()): string {
  return MADRID_DATE.format(now)
}
