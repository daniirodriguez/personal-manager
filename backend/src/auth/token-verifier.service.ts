import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';

export type TokenClaims = {
  sub: string;
  exp?: number;
  app_metadata?: { role?: unknown };
};

type CacheEntry = { claims: TokenClaims; expiresAt: number };

const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 500;

/**
 * Verifica tokens de sesión de Supabase.
 *
 * `auth.getClaims()` comprueba la firma y la caducidad. Si el proyecto usa
 * claves de firma asimétricas lo hace en local (descarga las claves públicas
 * una vez); si usa el secreto JWT clásico, pregunta al servidor de Supabase.
 * Para no repetir esa consulta en cada petición, el resultado se guarda
 * durante un minuto como máximo.
 */
@Injectable()
export class TokenVerifierService {
  private readonly supabase: ReturnType<typeof createClient>;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(config: ConfigService) {
    // getOrThrow: si faltan las variables, el servidor no arranca.
    // Es preferible a arrancar sin poder verificar a nadie.
    this.supabase = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_PUBLISHABLE_KEY'),
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );
  }

  /** Devuelve los datos del token si es válido, o `null` si no lo es. */
  async verify(token: string): Promise<TokenClaims | null> {
    const now = Date.now();

    const cached = this.cache.get(token);
    if (cached) {
      if (cached.expiresAt > now) return cached.claims;
      this.cache.delete(token);
    }

    const { data, error } = await this.supabase.auth.getClaims(token);
    if (error || !data?.claims?.sub) return null;

    const claims = data.claims as TokenClaims;
    const tokenExpiresAt =
      typeof claims.exp === 'number' ? claims.exp * 1000 : now;
    const expiresAt = Math.min(tokenExpiresAt, now + CACHE_TTL_MS);

    if (expiresAt > now) {
      if (this.cache.size >= CACHE_MAX_ENTRIES) this.cache.clear();
      this.cache.set(token, { claims, expiresAt });
    }

    return claims;
  }
}
