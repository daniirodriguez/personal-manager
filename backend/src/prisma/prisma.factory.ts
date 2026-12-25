import { Logger } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { SESSION_POOL_SIZE, sessionPoolUrl } from './session-pool-url';

/** Margen para abrir las conexiones rápidas antes de volver al modo normal. */
const CONNECT_TIMEOUT_MS = 10_000;

/**
 * Crea el cliente con el pooler de sesión cuando se puede. Si al arrancar no
 * responde o no quedan plazas, usa DATABASE_URL como siempre.
 */
export async function createPrismaService(
  env: NodeJS.ProcessEnv = process.env,
  create = (url?: string) =>
    new PrismaService(url ? { datasourceUrl: url } : undefined),
): Promise<PrismaService> {
  const url = sessionPoolUrl(env.DATABASE_URL, env.DB_POOL_MODE);
  if (!url) return create();

  const logger = new Logger('Prisma');
  const fast = create(url);
  try {
    await openAll(fast);
    logger.log('Base de datos: pooler de sesión.');
    return fast;
  } catch (err) {
    // Solo el código: el mensaje de Prisma lleva el host y el usuario.
    const { errorCode, message = '' } = err as Partial<
      Error & { errorCode: string }
    >;
    const code = message.includes('MaxClientsInSessionMode')
      ? 'no quedan plazas'
      : (errorCode ?? 'sin respuesta');
    logger.warn(
      `El pooler de sesión no está disponible (${code}): se usa el de transacciones.`,
    );
    // Sin esperar: con la red caída, cerrar también puede tardar.
    void fast.$disconnect().catch(() => undefined);
    return create();
  }
}

/** Abre ya todas las conexiones: si faltan plazas, se sabe al arrancar. */
async function openAll(client: PrismaService) {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error()), CONNECT_TIMEOUT_MS);
  });
  try {
    await Promise.race([
      Promise.all(
        Array.from(
          { length: SESSION_POOL_SIZE },
          () => client.$queryRaw`SELECT 1`,
        ),
      ),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
