import { createClient } from "@supabase/supabase-js"

// Único cliente de Supabase de toda la aplicación. Tener varios provoca el
// aviso "Multiple GoTrueClient instances" y comportamientos raros de sesión.
//
// La URL y la clave publicable NO son secretas: viajan en el JavaScript que
// descarga cualquier visitante. Lo que protege los datos son las reglas de
// Supabase (RLS y políticas del bucket) y el token que exige el backend.
// Nunca pongas aquí una clave "sb_secret_...".
//
// Si las variables de entorno no están definidas se usan los valores del
// proyecto de producción, para que un despliegue sin configurar no se rompa.
const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://TU-PROYECTO.supabase.co"
const supabasePublishableKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  "sb_publishable_..."

export const supabase = createClient(supabaseUrl, supabasePublishableKey)
