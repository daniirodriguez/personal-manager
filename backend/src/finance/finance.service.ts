import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CategoryDto,
  DebtDto,
  DebtPaymentDto,
  EntryDto,
  FinAccountDto,
  FinanceImportDto,
  TrackingDto,
} from './finance.dto';

const TRACKING_KEY = 'tracking';
interface TrackingStart {
  startDate: string; // AAAA-MM-DD
  startAmount: number;
}

type Partial<T> = { [K in keyof T]?: T[K] };
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
const monthRange = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return {
    gte: new Date(Date.UTC(y, m - 1, 1)),
    lt: new Date(Date.UTC(y, m, 1)),
  };
};
const trimOrNull = (v?: string | null) => (v == null ? v : v.trim() || null);

/** Finanzas personales: cuentas, presupuesto por bloques, anotaciones y deudas. */
@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(month: string) {
    const year = Number(month.slice(0, 4));
    const [accounts, categories, entries, debts, yearEntries] =
      await Promise.all([
        this.prisma.finAccount.findMany({
          orderBy: [{ order: 'asc' }, { name: 'asc' }],
        }),
        this.prisma.budgetCategory.findMany({
          orderBy: [{ block: 'asc' }, { order: 'asc' }, { createdAt: 'asc' }],
        }),
        this.prisma.finEntry.findMany({
          where: { date: monthRange(month) },
          orderBy: { date: 'desc' },
        }),
        this.prisma.debt.findMany({
          include: { payments: { orderBy: { date: 'asc' } } },
          orderBy: { since: 'desc' },
        }),
        this.prisma.finEntry.findMany({
          where: {
            date: {
              gte: new Date(Date.UTC(year, 0, 1)),
              lt: new Date(Date.UTC(year + 1, 0, 1)),
            },
          },
          select: {
            amount: true,
            date: true,
            category: { select: { block: true } },
          },
        }),
      ]);
    // Ingresos y gastos de cada mes del año, para el gráfico de ahorro.
    const months = Array.from({ length: 12 }, () => ({
      income: 0,
      expense: 0,
    }));
    for (const e of yearEntries) {
      const m = e.date.getUTCMonth();
      if (e.category.block === 'INGRESOS') months[m].income += e.amount;
      else months[m].expense += e.amount;
    }
    const tracking = await this.tracking();
    return { month, accounts, categories, entries, debts, months, tracking };
  }

  // ---------- seguimiento de «Dinero en cuentas» ----------
  /**
   * Saldo previsto de los bancos: el de partida + ingresos − gastos anotados
   * desde ese día. Las anotaciones pagadas con una cuenta de efectivo no cuentan.
   */
  async tracking() {
    const row = await this.prisma.financeSetting.findUnique({
      where: { key: TRACKING_KEY },
    });
    if (!row) return null;
    const start = row.value as unknown as TrackingStart;
    const entries = await this.prisma.finEntry.findMany({
      where: { date: { gte: day(start.startDate) } },
      select: {
        amount: true,
        category: { select: { block: true } },
        account: { select: { kind: true } },
      },
    });
    let income = 0;
    let expense = 0;
    for (const e of entries) {
      if (e.account?.kind === 'EFECTIVO') continue;
      if (e.category.block === 'INGRESOS') income += e.amount;
      else expense += e.amount;
    }
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      startDate: start.startDate,
      startAmount: start.startAmount,
      income: round(income),
      expense: round(expense),
      expected: round(start.startAmount + income - expense),
    };
  }
  async setTracking(dto: TrackingDto) {
    const value = {
      startDate: dto.startDate.slice(0, 10),
      startAmount: dto.startAmount,
    };
    await this.prisma.financeSetting.upsert({
      where: { key: TRACKING_KEY },
      create: { key: TRACKING_KEY, value },
      update: { value },
    });
    return this.tracking();
  }
  async clearTracking() {
    await this.prisma.financeSetting.deleteMany({
      where: { key: TRACKING_KEY },
    });
    return { deleted: true };
  }

  // ---------- cuentas ----------
  createAccount(dto: FinAccountDto) {
    return this.prisma.finAccount.create({
      data: {
        ...dto,
        name: dto.name.trim(),
        balanceUpdatedAt: dto.balance !== undefined ? new Date() : null,
      },
    });
  }
  updateAccount(id: string, dto: Partial<FinAccountDto>) {
    return this.prisma.finAccount.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.balance !== undefined && { balanceUpdatedAt: new Date() }),
        ...(dto.notes !== undefined && {
          notes: dto.notes?.trim() ? dto.notes : null,
          notesUpdatedAt: new Date(),
        }),
      },
    });
  }
  deleteAccount(id: string) {
    return this.prisma.finAccount
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }

  // ---------- categorías ----------
  createCategory(dto: CategoryDto) {
    return this.prisma.budgetCategory.create({
      data: { ...dto, name: dto.name.trim() },
    });
  }
  updateCategory(id: string, dto: Partial<CategoryDto>) {
    return this.prisma.budgetCategory.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.name !== undefined && { name: dto.name.trim() }),
      },
    });
  }
  deleteCategory(id: string) {
    return this.prisma.budgetCategory
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }

  // ---------- anotaciones ----------
  createEntry(dto: EntryDto) {
    return this.prisma.finEntry.create({
      data: {
        categoryId: dto.categoryId,
        amount: dto.amount,
        date: day(dto.date),
        accountId: dto.accountId || null,
        note: trimOrNull(dto.note),
      },
    });
  }
  updateEntry(id: string, dto: Partial<EntryDto>) {
    return this.prisma.finEntry.update({
      where: { id },
      data: {
        ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
        ...(dto.amount !== undefined && { amount: dto.amount }),
        ...(dto.date !== undefined && { date: day(dto.date) }),
        ...(dto.accountId !== undefined && {
          accountId: dto.accountId || null,
        }),
        ...(dto.note !== undefined && { note: trimOrNull(dto.note) }),
      },
    });
  }
  deleteEntry(id: string) {
    return this.prisma.finEntry
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }

  // ---------- deudas ----------
  createDebt(dto: DebtDto) {
    return this.prisma.debt.create({
      data: {
        person: dto.person.trim(),
        direction: dto.direction,
        total: dto.total,
        note: trimOrNull(dto.note),
        since: day(dto.since),
      },
    });
  }
  updateDebt(id: string, dto: Partial<DebtDto>) {
    return this.prisma.debt.update({
      where: { id },
      data: {
        ...(dto.person !== undefined && { person: dto.person.trim() }),
        ...(dto.direction !== undefined && { direction: dto.direction }),
        ...(dto.total !== undefined && { total: dto.total }),
        ...(dto.note !== undefined && { note: trimOrNull(dto.note) }),
        ...(dto.since !== undefined && { since: day(dto.since) }),
      },
    });
  }
  deleteDebt(id: string) {
    return this.prisma.debt
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }
  async addPayment(debtId: string, dto: DebtPaymentDto) {
    const debt = await this.prisma.debt.findUnique({ where: { id: debtId } });
    if (!debt) throw new NotFoundException('La deuda no existe.');
    return this.prisma.debtPayment.create({
      data: {
        debtId,
        amount: dto.amount,
        date: day(dto.date),
        note: trimOrNull(dto.note),
      },
    });
  }
  deletePayment(id: string) {
    return this.prisma.debtPayment
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }

  // ---------- importación (todo o nada) ----------
  async import(dto: FinanceImportDto) {
    return this.prisma.$transaction(
      async (tx) => {
        let accounts = 0;
        for (const [i, a] of dto.accounts.entries()) {
          await tx.finAccount.upsert({
            where: { name: a.name.trim() },
            create: {
              name: a.name.trim(),
              kind: a.kind,
              balance: a.balance,
              balanceUpdatedAt: new Date(),
              order: i,
            },
            update: { balance: a.balance, balanceUpdatedAt: new Date() },
          });
          accounts++;
        }
        const catIds = new Map<string, string>();
        for (const [i, c] of dto.categories.entries()) {
          const row = await tx.budgetCategory.upsert({
            where: { block_name: { block: c.block, name: c.name.trim() } },
            create: { name: c.name.trim(), block: c.block, order: i },
            update: {},
          });
          catIds.set(`${c.block}:${c.name.trim()}`, row.id);
        }
        let entries = 0;
        for (const e of dto.entries) {
          const categoryId = catIds.get(`${e.block}:${e.category.trim()}`);
          if (!categoryId) continue;
          // Un importe por mes y categoría, el día 1, para no duplicar si se importa dos veces.
          const date = new Date(`${e.month}-01T00:00:00.000Z`);
          const note = 'Importado de Excel';
          const existing = await tx.finEntry.findFirst({
            where: { categoryId, date, note },
          });
          if (existing)
            await tx.finEntry.update({
              where: { id: existing.id },
              data: { amount: e.amount },
            });
          else
            await tx.finEntry.create({
              data: { categoryId, amount: e.amount, date, note },
            });
          entries++;
        }
        for (const y of dto.years) {
          const date = new Date(Date.UTC(y.year, 11, 31));
          await tx.wealthSnapshot.upsert({
            where: { date },
            create: { date, netWorth: y.netWorth, source: 'importada' },
            update: { netWorth: y.netWorth, source: 'importada' },
          });
        }
        return {
          accounts,
          categories: dto.categories.length,
          entries,
          years: dto.years.length,
        };
      },
      { timeout: 60_000 },
    );
  }
}
