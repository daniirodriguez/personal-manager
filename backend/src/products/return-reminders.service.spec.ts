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
      updateMany: jest.Mock;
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
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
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

  it('envía el aviso de 7 días y lo reserva antes de enviarlo', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(7)]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).toHaveBeenCalledTimes(1);
    expect(transporter.sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'test-recipient@example.com',
        subject: 'Devolución próxima: Producto ficticio de prueba',
      }),
    );
    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'test-product-1', returnReminder7SentAt: null },
      data: { returnReminder7SentAt: expect.any(Date) },
    });
  });

  it('envía el aviso de 3 días y marca también el de 7', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(3)]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).toHaveBeenCalledTimes(1);
    expect(transporter.sendMail.mock.calls[0][0].text).toContain(
      'Plazo restante: 3 días',
    );
    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'test-product-1', returnReminder3SentAt: null },
      data: {
        returnReminder3SentAt: expect.any(Date),
        returnReminder7SentAt: expect.any(Date),
      },
    });
  });

  it('no pierde el aviso si el día exacto no se ejecutó: con 5 días avisa del de 7', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(5)]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).toHaveBeenCalledTimes(1);
    expect(transporter.sendMail.mock.calls[0][0].text).toContain(
      'Plazo restante: 5 días',
    );
  });

  it('con 5 días y el aviso de 7 ya enviado, no hace nada', async () => {
    prisma.product.findMany.mockResolvedValue([
      createProduct(5, {
        returnReminder7SentAt: new Date('2026-10-17T10:00:00Z'),
      }),
    ]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).not.toHaveBeenCalled();
    expect(prisma.product.updateMany).not.toHaveBeenCalled();
  });

  it('no avisa con más de 7 días ni con el plazo vencido', async () => {
    prisma.product.findMany.mockResolvedValue([
      createProduct(8, { id: 'a' }),
      createProduct(-1, { id: 'b' }),
    ]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).not.toHaveBeenCalled();
  });

  it('el día límite (0 días) avisa si no se había enviado el de 3', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(0)]);

    await service.checkReturnDeadlines();

    expect(transporter.sendMail.mock.calls[0][0].text).toContain(
      'Plazo restante: 0 días',
    );
  });

  it('solo consulta artículos que siguen en tu poder', async () => {
    await service.checkReturnDeadlines();

    expect(prisma.product.findMany).toHaveBeenCalledWith({
      where: {
        returnEligible: true,
        returnDeadline: { not: null },
        status: { in: ['DISPONIBLE', 'RESERVA'] },
      },
    });
  });

  it('no envía si otro servidor ya reservó el aviso', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(7)]);
    prisma.product.updateMany.mockResolvedValue({ count: 0 });

    await service.checkReturnDeadlines();

    expect(transporter.sendMail).not.toHaveBeenCalled();
  });

  it('si falla el correo, libera la reserva y sigue con el resto', async () => {
    prisma.product.findMany.mockResolvedValue([
      createProduct(7, { id: 'falla', sku: 'A' }),
      createProduct(7, { id: 'bien', sku: 'B' }),
    ]);
    transporter.sendMail
      .mockRejectedValueOnce(new Error('Error SMTP simulado'))
      .mockResolvedValueOnce({});

    await expect(service.checkReturnDeadlines()).resolves.toBeUndefined();

    expect(transporter.sendMail).toHaveBeenCalledTimes(2);
    expect(prisma.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'falla' },
      data: { returnReminder7SentAt: null, returnReminder3SentAt: null },
    });
  });

  it('no envía ni registra nada si falta la configuración del correo', async () => {
    prisma.product.findMany.mockResolvedValue([createProduct(7)]);
    config.get.mockImplementation(() => undefined);

    await expect(service.checkReturnDeadlines()).resolves.toBeUndefined();

    expect(transporter.sendMail).not.toHaveBeenCalled();
    expect(prisma.product.updateMany).not.toHaveBeenCalled();
  });
});
