/**
 * Conexiones por proceso en modo sesión. Cada una ocupa una plaza fija del
 * pooler (unas 15 en total) y en un despliegue conviven dos procesos.
 */
export const SESSION_POOL_SIZE = 4;

/**
 * Supabase ofrece dos poolers en el mismo host: el de transacciones (6543,
 * `pgbouncer=true`), con el que Prisma hace 5 viajes por consulta, y el de
 * sesión (5432), con el que hace 1.
 *
 * Devuelve la URL del de sesión solo si la recibida es claramente la del de
 * transacciones; en cualquier otro caso, null (se usa DATABASE_URL tal cual).
 * DB_POOL_MODE=transaction lo apaga.
 */
export function sessionPoolUrl(
  databaseUrl: string | undefined,
  mode?: string,
): string | null {
  if (!databaseUrl || mode?.trim().toLowerCase() === 'transaction') return null;
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return null;
  }
  if (
    !/^postgres(ql)?:$/.test(url.protocol) ||
    !url.hostname.toLowerCase().endsWith('.pooler.supabase.com') ||
    url.port !== '6543' ||
    url.searchParams.get('pgbouncer') !== 'true'
  ) {
    return null;
  }
  url.port = '5432';
  url.searchParams.delete('pgbouncer');
  url.searchParams.set('connection_limit', String(SESSION_POOL_SIZE));
  return url.toString();
}
