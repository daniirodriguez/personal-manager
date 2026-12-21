// @nestjs/config se publica solo como módulo ES y Jest no lo carga. Se
// sustituye por un doble mínimo: así, además, la prueba no lee el archivo .env.
jest.mock('@nestjs/config', () => {
  const values: Record<string, string> = {
    JOBS_SECRET: 'clave-de-prueba',
    ISSUER_NAME: 'Emisor de prueba',
    ISSUER_TAX_ID: '00000000T',
    ISSUER_ADDRESS: 'Calle Falsa 1',
  };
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
import { createValidationPipe } from './../src/validation';
import { TokenVerifierService } from './../src/auth/token-verifier.service';
import { MailService } from './../src/mail/mail.service';
import { InvestmentsService } from './../src/investments/investments.service';
import { WealthService } from './../src/wealth/wealth.service';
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
    appAsset: {
      findUnique: jest.fn().mockResolvedValue(null),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    saleInvoice: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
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
  const investments = {
    refreshAll: jest.fn().mockResolvedValue({ updated: 3, total: 3 }),
  };
  const wealth = {
    takeSnapshot: jest.fn().mockResolvedValue({ netWorth: 12000 }),
  };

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
      .overrideProvider(InvestmentsService)
      .useValue(investments)
      .overrideProvider(WealthService)
      .useValue(wealth)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(createValidationPipe());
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
        .expect({
          reservations: 2,
          returns: 1,
          prices: { updated: 3, total: 3 },
          snapshot: { netWorth: 12000 },
        });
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

    it('puede cambiar la fecha de compra', async () => {
      await request(app.getHttpServer())
        .patch('/products/p1')
        .set(as('token-admin'))
        .send({ purchaseDate: '2026-11-01T00:00:00.000Z' })
        .expect(200);
      const [args] = prisma.product.update.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      expect(args.data.purchaseDate).toBe('2026-11-01T00:00:00.000Z');
    });

    it('crea un producto con el cuerpo que envía la ficha', async () => {
      await request(app.getHttpServer())
        .post('/products')
        .set(as('token-admin'))
        .send({
          name: 'Zapatilla',
          category: 'Sneakers',
          sku: 'SKU-1',
          size: '42',
          status: 'DISPONIBLE',
          reservationReleaseDate: null,
          purchaseDate: '2026-11-01T00:00:00.000Z',
          supplier: 'Tienda',
          purchasePrice: 100,
          purchaseFiscalRegime: 'REBU',
          purchaseVatRate: null,
          additionalPrice: 0,
          isPaid: true,
          location: 'CASA',
          facturaUrl: null,
          returnEligible: false,
          receivedDate: null,
          returnWindowDays: null,
          salePayout: null,
          outboundShippingCost: null,
          fiscalRegime: null,
          exportDestination: null,
          sellPrice: null,
          sellPlatform: null,
          sellDate: null,
        })
        .expect(201);
      expect(prisma.product.create).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['un campo desconocido', { inventado: 1 }],
      ['el id', { id: 'id-elegido-por-el-cliente' }],
      ['la fecha de creación', { createdAt: '2020-01-01T00:00:00.000Z' }],
      [
        'la marca de aviso enviado',
        { returnReminder7SentAt: '2099-01-01T00:00:00.000Z' },
      ],
      [
        'el plazo de devolución calculado',
        { returnDeadline: '2099-01-01T00:00:00.000Z' },
      ],
      ['una fecha de compra no válida', { purchaseDate: 'no-es-una-fecha' }],
    ])('rechaza %s con 400 sin tocar la base de datos', async (_, body) => {
      await request(app.getHttpServer())
        .patch('/products/p1')
        .set(as('token-admin'))
        .send(body)
        .expect(400);
      expect(prisma.product.update).not.toHaveBeenCalled();
    });
  });

  describe('logo (/branding)', () => {
    it('cualquiera puede saber si hay logo, sin iniciar sesión', async () => {
      await request(app.getHttpServer())
        .get('/branding')
        .expect(200)
        .expect({ logo: null });
    });

    it('sin logo subido, /branding/logo da 404', async () => {
      await request(app.getHttpServer()).get('/branding/logo').expect(404);
    });

    it('el invitado no puede cambiar el logo', async () => {
      await request(app.getHttpServer())
        .put('/branding/logo')
        .set(as('token-guest'))
        .send({ mime: 'image/png', data: 'iVBORw0KGgo=' })
        .expect(403);
    });

    it('rechaza un archivo que no es una imagen', async () => {
      await request(app.getHttpServer())
        .put('/branding/logo')
        .set(as('token-admin'))
        .send({
          mime: 'image/png',
          data: Buffer.from('hola').toString('base64'),
        })
        .expect(400);
      expect(prisma.appAsset.upsert).not.toHaveBeenCalled();
    });
  });

  describe('finanzas, inversiones y patrimonio', () => {
    it.each(['/finance?month=2026-11', '/investments', '/wealth'])(
      'el invitado no puede leer %s',
      async (path) => {
        await request(app.getHttpServer())
          .get(path)
          .set(as('token-guest'))
          .expect(403);
      },
    );

    it('el punto de partida necesita fecha e importe válidos', async () => {
      await request(app.getHttpServer())
        .put('/finance/tracking')
        .set(as('token-admin'))
        .send({ startDate: 'diciembre', startAmount: 'mucho' })
        .expect(400);
      await request(app.getHttpServer())
        .put('/finance/tracking')
        .set(as('token-guest'))
        .send({ startDate: '2026-12-01', startAmount: 1000 })
        .expect(403);
    });

    it('las notas de una cuenta no pueden pasar de 100.000 caracteres', async () => {
      await request(app.getHttpServer())
        .patch('/finance/accounts/a1')
        .set(as('token-admin'))
        .send({ notes: 'x'.repeat(100_001) })
        .expect(400);
    });

    it('el mes debe tener formato AAAA-MM', async () => {
      await request(app.getHttpServer())
        .get('/finance?month=noviembre')
        .set(as('token-admin'))
        .expect(400);
    });
  });

  describe('cuentas (/accounts)', () => {
    it.each([
      ['get', '/accounts'],
      ['get', '/accounts/secret?kind=account&id=a1&field=password'],
    ] as const)('el invitado no puede leer %s %s', async (method, path) => {
      await request(app.getHttpServer())
        [method](path)
        .set(as('token-guest'))
        .expect(403);
    });

    it('sin token → 401', async () => {
      await request(app.getHttpServer()).get('/accounts').expect(401);
    });

    it('rechaza un tipo de secreto no válido', async () => {
      await request(app.getHttpServer())
        .get('/accounts/secret?kind=account&id=a1&field=ip')
        .set(as('token-admin'))
        .expect(400);
    });

    it('rechaza un CVV con letras', async () => {
      await request(app.getHttpServer())
        .post('/accounts/cards')
        .set(as('token-admin'))
        .send({ bank: 'bunq', cvv: '12a' })
        .expect(400);
    });
  });

  describe('facturas (/invoices)', () => {
    it.each([
      ['get', '/invoices'],
      ['get', '/invoices/issuer'],
    ] as const)('el invitado no puede leer %s %s', async (method, path) => {
      await request(app.getHttpServer())
        [method](path)
        .set(as('token-guest'))
        .expect(403);
    });

    it('sin token → 401', async () => {
      await request(app.getHttpServer()).get('/invoices/issuer').expect(401);
    });

    it('el invitado no puede borrar facturas', async () => {
      await request(app.getHttpServer())
        .delete('/invoices/i1')
        .set(as('token-guest'))
        .expect(403);
    });

    it('el administrador ve sus datos de emisor', async () => {
      await request(app.getHttpServer())
        .get('/invoices/issuer')
        .set(as('token-admin'))
        .expect(200)
        .expect({
          name: 'Emisor de prueba',
          taxId: '00000000T',
          address: 'Calle Falsa 1',
        });
    });

    it('rechaza un tipo de factura desconocido o campos de más en el comprador', async () => {
      await request(app.getHttpServer())
        .post('/invoices')
        .set(as('token-admin'))
        .send({ productId: 'p1', type: 'OTRA' })
        .expect(400);
      await request(app.getHttpServer())
        .post('/invoices')
        .set(as('token-admin'))
        .send({
          productId: 'p1',
          type: 'COMPLETA',
          buyer: {
            name: 'a',
            taxId: 'b',
            address: 'c',
            country: 'd',
            inventado: 1,
          },
        })
        .expect(400);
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
