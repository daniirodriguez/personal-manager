jest.mock('@nestjs/schedule', () => ({
  Cron: () => () => undefined,
}));

jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));

import { ConfigService } from '@nestjs/config';
import { ReturnRemindersService } from './return-reminders.service';

describe('ReturnRemindersService', () => {
  let service: ReturnRemindersService;
  let prisma: {
    product: {
      findMany: jest.Mock;
      update: jest.Mock;
    };
  };
  let transporter: { sendMail: jest.Mock };
  let config: { get: jest.Mock };

  const fixedDate = new Date(2026, 9, 24, 12, 0, 0);

  function createProduct(daysRemaining: number, overrides = {}) {
    const deadline = new Date(fixedDate);
    deadline.setDate(deadline.getDate() + daysRemaining);

    return {
      id: 'test-product-1',
      name: 'Producto ficticio de prueba',
      sku: 'TEST-001',
      status: 'DISPONIBLE',
      returnEligible: true,
      returnDeadline: deadline,
      returnReminder7SentAt: null,
      returnReminder3SentAt: null,
      ...overrides,
    };
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(fixedDate);

    prisma = {
      product: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
    };

    config = {
      get: jest.fn((key: string) => {
        const values: Record<string, string> = {
          SMTP_HOST: 'localhost',
          SMTP_PORT: '465',
          SMTP_SECURE: 'true',
          SMTP_USER: 'test@example.com',
          SMTP_PASSWORD: 'fake-password',
          MAIL_FROM: 'test@example.com',
          MAIL_TO: 'test-recipient@example.com',
        };
        return values[key];
      }),
    };

    transporter = { sendMail: jest.fn().mockResolvedValue({}) };

    service = new ReturnRemindersService(
      prisma as any,
      config as unknown as ConfigService,
    );

    // Sustituimos el transportador real por uno simulado.
    (service as any).transporter = transporter;
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('envía el aviso de 7 días y registra su envío', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(7)]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).toHaveBeenCalledTimes(1);
    expect(transporter.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'test-recipient@example.com',
        subject: 'Devolución próxima: Producto ficticio de prueba',
      }),
    );
    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'test-product-1' },
      data: { returnReminder7SentAt: expect.any(Date) },
    });
  });

  it('envía el aviso de 3 días y registra su envío', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(3)]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).toHaveBeenCalledTimes(1);
    expect(transporter.sendMail.mock.calls[0][0].text).toContain(
      'Plazo restante: 3 días',
    );
    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'test-product-1' },
      data: { returnReminder3SentAt: expect.any(Date) },
    });
  });

  it('no vuelve a enviar un aviso de 7 días ya registrado', async () => {
    prisma.product.findMany.mockResolvedValue([
      createProduct(7, {
        returnReminder7SentAt: new Date('2026-10-17T10:00:00Z'),
      }),
    ]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).not.toHaveBeenCalled();
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('consulta Prisma excluyendo productos vendidos', async () => {
    await service.checkReturnDeadlines();

    expect(prisma.product.findMany).toHaveBeenCalledWith({
      where: {
        returnEligible: true,
        returnDeadline: { not: null },
        status: { not: 'VENDIDO' },
      },
    });
  });

  it('no envía avisos cuando faltan 5 días', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(5)]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).not.toHaveBeenCalled();
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('no registra el aviso si falla el envío del correo', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(7)]);
    transporter.sendMail.mockRejectedValue(new Error('Error SMTP simulado'));

    await expect(service.checkReturnDeadlines()).rejects.toThrow(
      'Error SMTP simulado',
    );

    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('no envía ni registra el aviso si falta la configuración del correo', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(7)]);
    config.get.mockImplementation(() => undefined);

    // El servicio actual registra el error y termina sin lanzar excepción.
    await expect(service.checkReturnDeadlines()).resolves.toBeUndefined();

    expect(transporter.sendMail).not.toHaveBeenCalled();
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('no duplica el aviso después de registrar el primero', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(7)]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).toHaveBeenCalledTimes(1);
    expect(prisma.product.update).toHaveBeenCalledTimes(1);

    // El siguiente ciclo encuentra el aviso ya registrado.
    prisma.product.findMany.mockResolvedValue([
      createProduct(7, { returnReminder7SentAt: fixedDate }),
    ]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).toHaveBeenCalledTimes(1);
    expect(prisma.product.update).toHaveBeenCalledTimes(1);
  });
});
