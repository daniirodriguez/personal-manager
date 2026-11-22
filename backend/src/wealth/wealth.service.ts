import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InvestmentsService } from '../investments/investments.service';
import { madridCalendarDate } from '../products/reservation-reminders.service';

const TICKETS = /entrada|ticket/i;

/**
 * Patrimonio neto = cuentas + efectivo + otros bienes + inversiones (a precio
 * actual) + negocio (stock pagado y cobros pendientes) + lo que te deben − lo que debes.
 */
@Injectable()
export class WealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly investments: InvestmentsService,
  ) {}

  async current() {
    const [accounts, products, debts, portfolio] = await Promise.all([
      this.prisma.finAccount.findMany({ where: { archived: false } }),
      this.prisma.product.findMany({
        where: {
          status: { in: ['DISPONIBLE', 'RESERVA', 'ENVIO', 'PENDIENTE'] },
        },
        select: {
          status: true,
          isPaid: true,
          isCollected: true,
          purchasePrice: true,
          additionalPrice: true,
          sellPrice: true,
          category: true,
        },
      }),
      this.prisma.debt.findMany({ include: { payments: true } }),
      this.investments.totals(),
    ]);

    const sum = (kinds: string[]) =>
      accounts
        .filter((a) => kinds.includes(a.kind))
        .reduce((s, a) => s + a.balance, 0);
    const stock = products.filter(
      (p) => (p.status === 'DISPONIBLE' || p.status === 'RESERVA') && p.isPaid,
    );
    const cost = (p: {
      purchasePrice: number;
      additionalPrice: number | null;
    }) => p.purchasePrice + (p.additionalPrice ?? 0);
    const tickets = stock
      .filter((p) => TICKETS.test(p.category ?? ''))
      .reduce((s, p) => s + cost(p), 0);
    const goods = stock
      .filter((p) => !TICKETS.test(p.category ?? ''))
      .reduce((s, p) => s + cost(p), 0);
    const receivable = products
      .filter(
        (p) =>
          (p.status === 'ENVIO' || p.status === 'PENDIENTE') && !p.isCollected,
      )
      .reduce((s, p) => s + (p.sellPrice ?? 0), 0);
    const left = (d: (typeof debts)[number]) =>
      Math.max(d.total - d.payments.reduce((s, p) => s + p.amount, 0), 0);
    const owed = debts
      .filter((d) => d.direction === 'DEBO')
      .reduce((s, d) => s + left(d), 0);
    const toMe = debts
      .filter((d) => d.direction === 'ME_DEBEN')
      .reduce((s, d) => s + left(d), 0);

    const breakdown = {
      banco: sum(['BANCO', 'HUCHA', 'CREDITO']),
      efectivo: sum(['EFECTIVO']),
      otros: sum(['OTRO']),
      inversiones: portfolio.value,
      stock: goods,
      entradas: tickets,
      cobros: receivable,
      teDeben: toMe,
      debes: owed,
    };
    const netWorth =
      breakdown.banco +
      breakdown.efectivo +
      breakdown.otros +
      breakdown.inversiones +
      breakdown.stock +
      breakdown.entradas +
      breakdown.cobros +
      breakdown.teDeben -
      breakdown.debes;
    return { netWorth, breakdown, portfolio };
  }

  async overview() {
    const [current, snapshots] = await Promise.all([
      this.current(),
      this.prisma.wealthSnapshot.findMany({ orderBy: { date: 'asc' } }),
    ]);
    return { ...current, snapshots };
  }

  /** Foto del día (se sobrescribe si ya existe). La lanza la revisión diaria. */
  async takeSnapshot() {
    const c = await this.current();
    const date = madridCalendarDate(new Date());
    const data = {
      netWorth: c.netWorth,
      portfolio: c.portfolio.value,
      invested: c.portfolio.invested,
      breakdown: c.breakdown as unknown as Prisma.InputJsonValue,
      source: 'diaria',
    };
    await this.prisma.wealthSnapshot.upsert({
      where: { date },
      create: { date, ...data },
      update: data,
    });
    return { netWorth: Math.round(c.netWorth) };
  }
}
