jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

import { FinanceService } from './finance.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('FinanceService.tracking (dinero en cuentas previsto)', () => {
  const entry = (amount: number, block: string, kind: string | null) => ({
    amount,
    category: { block },
    account: kind ? { kind } : null,
  });

  it('suma ingresos, resta gastos y deja fuera lo pagado en efectivo', async () => {
    const prisma = {
      financeSetting: {
        findUnique: jest.fn().mockResolvedValue({
          value: { startDate: '2026-12-01', startAmount: 1000 },
        }),
      },
      finEntry: {
        findMany: jest.fn().mockResolvedValue([
          entry(1200, 'INGRESOS', 'BANCO'),
          entry(300.5, 'VITALES', null), // sin cuenta: cuenta como banco
          entry(50, 'EXTRAORDINARIOS', 'EFECTIVO'), // efectivo: fuera
          entry(100, 'INGRESOS', 'EFECTIVO'), // efectivo: fuera
        ]),
      },
    };
    const svc = new FinanceService(prisma as unknown as PrismaService);
    await expect(svc.tracking()).resolves.toEqual({
      startDate: '2026-12-01',
      startAmount: 1000,
      income: 1200,
      expense: 300.5,
      expected: 1899.5,
    });
    expect(prisma.finEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { date: { gte: new Date('2026-12-01T00:00:00.000Z') } },
      }),
    );
  });

  it('sin punto de partida no hay seguimiento', async () => {
    const prisma = {
      financeSetting: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const svc = new FinanceService(prisma as unknown as PrismaService);
    await expect(svc.tracking()).resolves.toBeNull();
  });
});
