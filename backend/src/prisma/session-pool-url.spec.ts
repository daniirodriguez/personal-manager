import { sessionPoolUrl } from './session-pool-url';

const HOST = 'aws-0-eu-west-1.pooler.supabase.com';
const POOLER = `postgresql://postgres.abc:cl%40ve%2F1@${HOST}:6543/postgres`;

describe('sessionPoolUrl', () => {
  it('pasa del pooler de transacciones al de sesión', () => {
    expect(sessionPoolUrl(`${POOLER}?pgbouncer=true`)).toBe(
      `postgresql://postgres.abc:cl%40ve%2F1@${HOST}:5432/postgres?connection_limit=4`,
    );
  });

  it('conserva el resto de parámetros y limita las conexiones', () => {
    const url = new URL(
      sessionPoolUrl(
        `${POOLER}?sslmode=require&pgbouncer=true&connection_limit=20&pool_timeout=30&schema=public`,
      ),
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      sslmode: 'require',
      connection_limit: '4',
      pool_timeout: '30',
      schema: 'public',
    });
  });

  it('se apaga con DB_POOL_MODE=transaction', () => {
    const url = `${POOLER}?pgbouncer=true`;
    expect(sessionPoolUrl(url, 'transaction')).toBeNull();
    expect(sessionPoolUrl(url, ' Transaction ')).toBeNull();
    expect(sessionPoolUrl(url, '')).not.toBeNull();
  });

  it.each([
    ['sin definir', undefined],
    ['vacía', ''],
    ['no es una URL', 'no-es-una-url'],
    ['otro protocolo', `https://${HOST}:6543/postgres?pgbouncer=true`],
    ['local', 'postgresql://p:p@localhost:6543/erpdb?pgbouncer=true'],
    ['ya es de sesión', POOLER.replace('6543', '5432')],
    ['sin puerto', `postgresql://p:p@${HOST}/postgres?pgbouncer=true`],
    ['sin pgbouncer', POOLER],
    ['pgbouncer=false', `${POOLER}?pgbouncer=false`],
    [
      'conexión directa',
      'postgresql://p:p@db.abc.supabase.co:6543/postgres?pgbouncer=true',
    ],
    [
      'host que solo se parece',
      `postgresql://p:p@${HOST}.ejemplo.com:6543/postgres?pgbouncer=true`,
    ],
  ])('no toca nada: %s', (_caso, url) => {
    expect(sessionPoolUrl(url)).toBeNull();
  });
});
