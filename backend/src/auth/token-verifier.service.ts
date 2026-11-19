import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';

export type TokenClaims = {
  sub: string;
  exp?: number;
  /** Nivel de autenticación: 'aal1' (contraseña) o 'aal2' (con segundo paso). */
  aal?: string;
  app_metadata?: { role?: unknown };
};

type CacheEntry = { claims: TokenClaims; expiresAt: number };

const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 500;

/** Quita espacios y comillas que se cuelan al pegar valores en un panel. */
function cleanEnvValue(value: string): string {
  return value
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
}

/** Lee la cabecera y el emisor de un JWT sin verificarlo, solo para diagnóstico. */
function describeToken(token: string): string {
  try {
    const [rawHeader, rawPayload] = token.split('.');
    const header = JSON.parse(
      Buffer.from(rawHeader, 'base64url').toString('utf8'),
    ) as { alg?: string; kid?: string };
    const payload = JSON.parse(
      Buffer.from(rawPayload, 'base64url').toString('utf8'),
    ) as { iss?: string; exp?: number };
    const exp =
      typeof payload.exp === 'number'
        ? new Date(payload.exp * 1000).toISOString()
        : '?';
    return `alg=${header.alg ?? '?'} kid=${header.kid ?? '-'} iss=${payload.iss ?? '?'} exp=${exp}`;
  } catch {
    return 'no es un JWT legible';
  }
}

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
  private readonly logger = new Logger(TokenVerifierService.name);

  constructor(config: ConfigService) {
    // getOrThrow: si faltan las variables, el servidor no arranca.
    // Es preferible a arrancar sin poder verificar a nadie.
    const url = cleanEnvValue(config.getOrThrow<string>('SUPABASE_URL'))
      .replace(/\/+$/, '')
      .replace(/\/(rest|auth)\/v1$/, '');
    const key = cleanEnvValue(
      config.getOrThrow<string>('SUPABASE_PUBLISHABLE_KEY'),
    );

    // Ninguno de los dos valores es secreto; se registran para poder
    // comprobar en los logs contra qué proyecto se validan las sesiones.
    this.logger.log(
      `Validando sesiones contra ${url} (clave ${key.slice(0, 15)}…, ${key.length} caracteres; WebCrypto ${'subtle' in (globalThis.crypto ?? {}) ? 'sí' : 'no'})`,
    );
    if (key.startsWith('sb_secret_')) {
      this.logger.error(
        'SUPABASE_PUBLISHABLE_KEY contiene una clave secreta. Usa la "publishable".',
      );
    }

    this.supabase = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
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
    if (error || !data?.claims?.sub) {
      // Nunca se registra el token, solo por qué se ha rechazado.
      this.logger.warn(
        `Sesión rechazada: ${error ? `${error.name}: ${error.message}` : 'el token no identifica a un usuario'} (${describeToken(token)})`,
      );
      return null;
    }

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
