import { createClient } from "@supabase/supabase-js"

// Único cliente de Supabase de toda la aplicación. Tener varios provoca el
// aviso "Multiple GoTrueClient instances" y comportamientos raros de sesión.
//
// La URL y la clave publicable NO son secretas: viajan en el JavaScript que
// descarga cualquier visitante. Lo que protege los datos son las reglas de
// Supabase (RLS y políticas del bucket) y el token que exige el backend.
// Nunca pongas aquí una clave "sb_secret_...".
//
// La URL y la clave se leen de las variables de entorno (.env.local en local
// y Environment Variables en Vercel), así no quedan escritas en el repositorio.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error(
    "Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: ponlas en .env.local (o en Vercel).",
  )
}

export const supabase = createClient(supabaseUrl, supabasePublishableKey)
