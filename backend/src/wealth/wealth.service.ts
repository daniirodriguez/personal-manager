import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  InvestmentsService,
  position,
} from '../investments/investments.service';
import { PricesService } from '../investments/prices.service';
import { madridCalendarDate } from '../products/reservation-reminders.service';

const TICKETS = /entrada|ticket/i;

/** Qué incluía la cifra de la hoja PN respecto a las inversiones. */
export const PN_INCLUDES = ['NADA', 'COSTE', 'VALOR'] as const;
export type PnIncludes = (typeof PN_INCLUDES)[number];
interface YearBreakdown {
  pnOriginal: number;
  includes: PnIncludes;
  missingPrices?: string[];
}

/** Patrimonio del año a partir de la cifra de PN y las inversiones a 31/12. */
export function adjustYear(
  pn: number,
  includes: PnIncludes,
  value: number,
  invested: number,
) {
  if (includes === 'NADA') return pn + value;
  if (includes === 'COSTE') return pn - invested + value;
  return pn;
}

/**
 * Patrimonio neto = cuentas + efectivo + otros bienes + inversiones (a precio
 * actual) + negocio (stock pagado y cobros pendientes) + lo que te deben − lo que debes.
 */
@Injectable()
export class WealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly investments: InvestmentsService,
    private readonly prices: PricesService,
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

  /**
   * Recalcula los años importados de la hoja PN: suma el valor que tenían las
   * inversiones el último día del año (con las operaciones hasta esa fecha y el
   * cierre de ese día). La cifra original de PN se conserva en el desglose.
   */
  async rebuildYears(onlyYear?: number, includes?: PnIncludes) {
    const today = madridCalendarDate(new Date());
    const [snaps, assets] = await Promise.all([
      this.prisma.wealthSnapshot.findMany({
        where: { source: 'importada', date: { lt: today } },
        orderBy: { date: 'asc' },
      }),
      this.prisma.investmentAsset.findMany({ include: { txs: true } }),
    ]);
    const result: { year: number; netWorth: number; portfolio: number }[] = [];
    for (const snap of snaps) {
      const year = snap.date.getUTCFullYear();
      if (onlyYear && year !== onlyYear) continue;
      const prev = (snap.breakdown ?? {}) as Partial<YearBreakdown>;
      const pn =
        typeof prev.pnOriginal === 'number' ? prev.pnOriginal : snap.netWorth;
      const mode: PnIncludes =
        includes ??
        (prev.includes && PN_INCLUDES.includes(prev.includes)
          ? prev.includes
          : 'NADA');
      const date = snap.date.toISOString().slice(0, 10);
      let value = 0;
      let invested = 0;
      const missing: string[] = [];
      for (const a of assets) {
        const txs = a.txs.filter(
          (t) => t.date.toISOString().slice(0, 10) <= date,
        );
        const pos = position(txs);
        if (pos.units <= 0) continue;
        let price: number | null = null;
        if (a.priceSource !== 'MANUAL' && a.quoteSymbol) {
          try {
            price = await this.prices.closeOn(
              a.priceSource,
              a.quoteSymbol,
              date,
            );
          } catch {
            price = null;
          }
        }
        if (price == null) {
          // Sin cierre de ese día: precio de la última operación hasta esa fecha.
          missing.push(a.name);
          price =
            [...txs].sort((x, y) => y.date.getTime() - x.date.getTime())[0]
              ?.price ?? 0;
        }
        value += pos.units * price;
        invested += pos.cost;
      }
      const breakdown: YearBreakdown = {
        pnOriginal: pn,
        includes: mode,
        ...(missing.length && { missingPrices: missing }),
      };
      const netWorth = adjustYear(pn, mode, value, invested);
      await this.prisma.wealthSnapshot.update({
        where: { id: snap.id },
        data: {
          netWorth,
          portfolio: value,
          invested,
          breakdown: breakdown as unknown as Prisma.InputJsonValue,
        },
      });
      result.push({
        year,
        netWorth: Math.round(netWorth * 100) / 100,
        portfolio: Math.round(value * 100) / 100,
      });
    }
    return result;
  }
}
