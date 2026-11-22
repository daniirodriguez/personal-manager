import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PricesService } from './prices.service';
import { AssetDto, TxDto } from './investments.dto';

type Partial<T> = { [K in keyof T]?: T[K] };
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);

/** Posición actual a partir de las operaciones (coste medio ponderado). */
export function position(
  txs: {
    type: string;
    units: number;
    price: number;
    fee: number;
    date: Date;
  }[],
) {
  let units = 0;
  let cost = 0;
  for (const t of [...txs].sort(
    (a, b) => a.date.getTime() - b.date.getTime(),
  )) {
    if (t.type === 'COMPRA') {
      units += t.units;
      cost += t.units * t.price + t.fee;
    } else {
      const avg = units > 0 ? cost / units : 0;
      units -= t.units;
      cost -= avg * t.units;
    }
  }
  return { units: Math.max(units, 0), cost: Math.max(cost, 0) };
}

@Injectable()
export class InvestmentsService {
  private readonly logger = new Logger(InvestmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly prices: PricesService,
  ) {}

  list() {
    return this.prisma.investmentAsset.findMany({
      include: { txs: { orderBy: { date: 'asc' } } },
      orderBy: [{ broker: 'asc' }, { name: 'asc' }],
    });
  }

  search(q: string) {
    return this.prices.search(q);
  }

  async createAsset(dto: AssetDto) {
    const asset = await this.prisma.investmentAsset.create({
      data: {
        ...dto,
        name: dto.name.trim(),
        broker: dto.broker.trim(),
        lastPriceAt: dto.lastPrice != null ? new Date() : null,
      },
    });
    await this.refreshOne(asset.id).catch(() => undefined);
    return this.prisma.investmentAsset.findUnique({
      where: { id: asset.id },
      include: { txs: true },
    });
  }
  async updateAsset(id: string, dto: Partial<AssetDto>) {
    await this.prisma.investmentAsset.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.lastPrice !== undefined && { lastPriceAt: new Date() }),
      },
    });
    if (dto.quoteSymbol !== undefined || dto.priceSource !== undefined)
      await this.refreshOne(id).catch(() => undefined);
    return this.prisma.investmentAsset.findUnique({
      where: { id },
      include: { txs: true },
    });
  }
  deleteAsset(id: string) {
    return this.prisma.investmentAsset
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }

  createTx(assetId: string, dto: TxDto) {
    return this.prisma.investmentTx.create({
      data: {
        assetId,
        type: dto.type,
        date: day(dto.date),
        units: dto.units,
        price: dto.price,
        fee: dto.fee ?? 0,
        note: dto.note?.trim() || null,
      },
    });
  }
  updateTx(id: string, dto: Partial<TxDto>) {
    return this.prisma.investmentTx.update({
      where: { id },
      data: { ...dto, ...(dto.date !== undefined && { date: day(dto.date) }) },
    });
  }
  deleteTx(id: string) {
    return this.prisma.investmentTx
      .delete({ where: { id } })
      .then(() => ({ deleted: true }));
  }

  /** Actualiza el precio de un activo. Un fallo se guarda en priceError. */
  async refreshOne(id: string) {
    const a = await this.prisma.investmentAsset.findUniqueOrThrow({
      where: { id },
    });
    if (a.priceSource === 'MANUAL' || !a.quoteSymbol) return a;
    try {
      const q =
        a.priceSource === 'KRAKEN'
          ? await this.prices.kraken(a.quoteSymbol)
          : await this.prices.yahoo(a.quoteSymbol);
      return await this.prisma.investmentAsset.update({
        where: { id },
        data: {
          lastPrice: q.price,
          prevClose: q.prevClose,
          lastPriceAt: new Date(),
          priceError: null,
          history: q.history,
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Precio de ${a.name}: ${message}`);
      return this.prisma.investmentAsset.update({
        where: { id },
        data: { priceError: message.slice(0, 300) },
      });
    }
  }

  async refreshAll() {
    const assets = await this.prisma.investmentAsset.findMany({
      where: { archived: false },
      select: { id: true },
    });
    let ok = 0;
    for (const a of assets) {
      const r = await this.refreshOne(a.id);
      if (!r.priceError) ok++;
    }
    return { updated: ok, total: assets.length };
  }

  /** Valor y coste de la cartera con los últimos precios. */
  async totals() {
    const assets = await this.prisma.investmentAsset.findMany({
      where: { archived: false },
      include: { txs: true },
    });
    let value = 0;
    let invested = 0;
    for (const a of assets) {
      const p = position(a.txs);
      invested += p.cost;
      value += p.units * (a.lastPrice ?? 0);
    }
    return { value, invested };
  }
}
