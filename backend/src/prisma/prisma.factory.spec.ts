import { Logger } from '@nestjs/common';
import { createPrismaService } from './prisma.factory';
import type { PrismaService } from './prisma.service';

const DATABASE_URL =
  'postgresql://postgres.abc:secreta@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true';

describe('createPrismaService', () => {
  const setup = (query: () => Promise<unknown>) => {
    const urls: (string | undefined)[] = [];
    const clients: { $queryRaw: jest.Mock; $disconnect: jest.Mock }[] = [];
    const create = (url?: string) => {
      urls.push(url);
      const client = {
        $queryRaw: jest.fn(query),
        $disconnect: jest.fn().mockResolvedValue(undefined),
      };
      clients.push(client);
      return client as unknown as PrismaService;
    };
    return { urls, clients, create };
  };
  let logs: string[];

  beforeEach(() => {
    logs = [];
    const save = (m: string) => void logs.push(m);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(save);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(save);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('usa el pooler de sesión si responde', async () => {
    const { urls, clients, create } = setup(() => Promise.resolve([]));
    const client = await createPrismaService({ DATABASE_URL }, create);
    expect(client).toBe(clients[0]);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(':5432/');
    expect(clients[0].$queryRaw).toHaveBeenCalledTimes(4);
  });

  it('vuelve a DATABASE_URL si falla, sin escribir la URL en el log', async () => {
    const { urls, clients, create } = setup(() =>
      Promise.reject(
        Object.assign(new Error(`FATAL ${DATABASE_URL}`), {
          errorCode: 'P1001',
        }),
      ),
    );
    const client = await createPrismaService({ DATABASE_URL }, create);
    expect(client).toBe(clients[1]);
    expect(urls[1]).toBeUndefined();
    expect(clients[0].$disconnect).toHaveBeenCalled();
    expect(logs.join()).toContain('P1001');
    expect(logs.join()).not.toMatch(/secreta|supabase\.com|postgres/);
  });

  it('vuelve a DATABASE_URL si no contesta a tiempo', async () => {
    jest.useFakeTimers();
    const { clients, create } = setup(() => new Promise(() => undefined));
    const pending = createPrismaService({ DATABASE_URL }, create);
    await jest.advanceTimersByTimeAsync(10_000);
    expect(await pending).toBe(clients[1]);
  });

  it('con DB_POOL_MODE=transaction o sin Supabase no prueba nada', async () => {
    const { urls, create } = setup(() => Promise.resolve([]));
    await createPrismaService(
      { DATABASE_URL, DB_POOL_MODE: 'transaction' },
      create,
    );
    await createPrismaService(
      { DATABASE_URL: 'postgresql://p:p@localhost:5433/erpdb' },
      create,
    );
    expect(urls).toEqual([undefined, undefined]);
  });
});
