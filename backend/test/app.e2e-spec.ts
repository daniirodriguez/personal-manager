// @nestjs/config se publica solo como módulo ES y Jest no lo carga. Se
// sustituye por un doble mínimo: así, además, la prueba no lee el archivo .env.
jest.mock('@nestjs/config', () => {
  const values: Record<string, string> = { JOBS_SECRET: 'clave-de-prueba' };
  class ConfigService {
    get(key: string): string | undefined {
      return values[key];
    }
    getOrThrow(key: string): never {
      throw new Error(`Variable no disponible en las pruebas: ${key}`);
    }
  }
  class ConfigModule {
    static forRoot() {
      return {
        module: ConfigModule,
        global: true,
        providers: [ConfigService],
        exports: [ConfigService],
      };
    }
  }
  return { ConfigModule, ConfigService };
});
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { TokenVerifierService } from './../src/auth/token-verifier.service';
import { MailService } from './../src/mail/mail.service';
import { PrismaService } from './../src/prisma/prisma.service';
import { ReservationRemindersService } from './../src/products/reservation-reminders.service';
import { ReturnRemindersService } from './../src/products/return-reminders.service';

/**
 * Prueba la aplicación completa (módulos, guard global y controladores)
 * SIN tocar la base de datos, Supabase ni el correo: esas tres piezas se
 * sustituyen por dobles. Es seguro ejecutarla aunque .env apunte a producción.
 */
describe('API (e2e, sin servicios externos)', () => {
  let app: INestApplication<App>;

  const product = { id: 'p1', name: 'Producto de prueba' };
  const prisma = {
    product: {
      findMany: jest.fn().mockResolvedValue([product]),
      findUnique: jest.fn().mockResolvedValue(product),
      create: jest.fn().mockResolvedValue(product),
      update: jest.fn().mockResolvedValue(product),
      delete: jest.fn().mockResolvedValue(product),
    },
  };

  const TOKENS: Record<string, object> = {
    'token-admin': {
      sub: 'u-admin',
      aal: 'aal2',
      app_metadata: { role: 'admin' },
    },
    'token-admin-sin-2fa': {
      sub: 'u-admin',
      aal: 'aal1',
      app_metadata: { role: 'admin' },
    },
    'token-guest': { sub: 'u-guest', app_metadata: { role: 'guest' } },
    'token-sin-rol': { sub: 'u-nuevo', app_metadata: {} },
  };
  const tokenVerifier = {
    verify: jest.fn((token: string) => Promise.resolve(TOKENS[token] ?? null)),
  };

  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  const mail = {
    missingSettings: jest.fn(() => [] as string[]),
    send: jest.fn().mockResolvedValue(undefined),
  };
  const reservations = {
    checkReservationReleases: jest.fn().mockResolvedValue(2),
  };
  const returns = { checkReturnDeadlines: jest.fn().mockResolvedValue(1) };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(TokenVerifierService)
      .useValue(tokenVerifier)
      .overrideProvider(ReturnRemindersService)
      .useValue(returns)
      .overrideProvider(ReservationRemindersService)
      .useValue(reservations)
      .overrideProvider(MailService)
      .useValue(mail)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    Object.values(prisma.product).forEach((mock) => mock.mockClear());
    jest.clearAllMocks();
  });

  describe('tareas diarias (/jobs)', () => {
    it.each([undefined, 'otra-clave'])(
      'sin la clave correcta (%s) → 401 y no revisa nada',
      async (secret) => {
        const req = request(app.getHttpServer()).post('/jobs/daily');
        if (secret) req.set('x-jobs-secret', secret);
        await req.expect(401);
        expect(reservations.checkReservationReleases).not.toHaveBeenCalled();
        expect(returns.checkReturnDeadlines).not.toHaveBeenCalled();
      },
    );

    it('un token de sesión no sirve como clave de tareas', async () => {
      await request(app.getHttpServer())
        .post('/jobs/daily')
        .set(as('token-admin'))
        .expect(401);
    });

    it('con la clave → 200 y lanza las dos revisiones', async () => {
      await request(app.getHttpServer())
        .post('/jobs/daily')
        .set('x-jobs-secret', 'clave-de-prueba')
        .expect(200)
        .expect({ reservations: 2, returns: 1 });
    });

    it('si falta configurar el correo → 503 y no reserva avisos', async () => {
      mail.missingSettings.mockReturnValueOnce(['RESEND_API_KEY']);
      await request(app.getHttpServer())
        .post('/jobs/daily')
        .set('x-jobs-secret', 'clave-de-prueba')
        .expect(503);
      expect(reservations.checkReservationReleases).not.toHaveBeenCalled();
    });

    it('el correo de prueba exige la clave', async () => {
      await request(app.getHttpServer()).post('/jobs/test-email').expect(401);
      await request(app.getHttpServer())
        .post('/jobs/test-email')
        .set('x-jobs-secret', 'clave-de-prueba')
        .expect(200);
      expect(mail.send).toHaveBeenCalledTimes(1);
    });
  });

  it('GET / es pública (comprobación de salud)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });

  describe('sin token', () => {
    it.each([
      ['get', '/products'],
      ['get', '/products/p1'],
      ['post', '/products'],
      ['patch', '/products/p1'],
      ['delete', '/products/p1'],
    ] as const)(
      '%s %s → 401 y no llega a la base de datos',
      async (method, path) => {
        await request(app.getHttpServer())[method](path).send({}).expect(401);
        Object.values(prisma.product).forEach((mock) =>
          expect(mock).not.toHaveBeenCalled(),
        );
      },
    );

    it('un token inventado → 401', async () => {
      await request(app.getHttpServer())
        .get('/products')
        .set(as('inventado'))
        .expect(401);
      expect(prisma.product.findMany).not.toHaveBeenCalled();
    });
  });

  describe('usuario registrado sin rol', () => {
    it('GET /products → 403', async () => {
      await request(app.getHttpServer())
        .get('/products')
        .set(as('token-sin-rol'))
        .expect(403);
      expect(prisma.product.findMany).not.toHaveBeenCalled();
    });
  });

  describe('invitado', () => {
    it('puede leer', async () => {
      await request(app.getHttpServer())
        .get('/products')
        .set(as('token-guest'))
        .expect(200)
        .expect([product]);
    });

    it.each([
      ['post', '/products'],
      ['patch', '/products/p1'],
      ['delete', '/products/p1'],
    ] as const)('%s %s → 403', async (method, path) => {
      await request(app.getHttpServer())
        [method](path)
        .set(as('token-guest'))
        .send({ name: 'x' })
        .expect(403);
      expect(prisma.product.create).not.toHaveBeenCalled();
      expect(prisma.product.update).not.toHaveBeenCalled();
      expect(prisma.product.delete).not.toHaveBeenCalled();
    });
  });

  it('administrador sin verificación en dos pasos → 403', async () => {
    await request(app.getHttpServer())
      .get('/products')
      .set(as('token-admin-sin-2fa'))
      .expect(403);
    expect(prisma.product.findMany).not.toHaveBeenCalled();
  });

  describe('administrador', () => {
    it('puede leer', async () => {
      await request(app.getHttpServer())
        .get('/products')
        .set(as('token-admin'))
        .expect(200)
        .expect([product]);
    });

    it('puede borrar', async () => {
      await request(app.getHttpServer())
        .delete('/products/p1')
        .set(as('token-admin'))
        .expect(200);
      expect(prisma.product.delete).toHaveBeenCalledTimes(1);
    });
  });

  it('las rutas del antiguo módulo users ya no existen', async () => {
    await request(app.getHttpServer())
      .post('/users')
      .set(as('token-admin'))
      .send({ email: 'a@example.com', password: 'x', role: 'ADMIN' })
      .expect(404);
  });
});
