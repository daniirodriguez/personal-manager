jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

import { position } from './investments.service';
import { PricesService } from './prices.service';
import { parseEurostat } from './inflation.service';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe('position (coste medio ponderado)', () => {
  it('suma compras con comisión y descuenta ventas al coste medio', () => {
    const p = position([
      { type: 'COMPRA', units: 2, price: 100, fee: 2, date: d('2026-01-01') },
      { type: 'COMPRA', units: 2, price: 200, fee: 2, date: d('2026-02-01') },
      { type: 'VENTA', units: 1, price: 300, fee: 0, date: d('2026-03-01') },
    ]);
    expect(p.units).toBe(3);
    expect(p.cost).toBeCloseTo(604 * 0.75, 6); // coste medio 151 por unidad
  });

  it('sin operaciones no hay posición', () => {
    expect(position([])).toEqual({ units: 0, cost: 0 });
  });
});

describe('PricesService', () => {
  const svc = new PricesService();
  const reply = (body: unknown) =>
    Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
  afterEach(() => jest.restoreAllMocks());

  it('lee el precio de Kraken y su histórico semanal', async () => {
    global.fetch = jest.fn((url: string) =>
      url.includes('Ticker')
        ? reply({
            error: [],
            result: { XXBTZEUR: { c: ['54000.1', '1'], o: '53000' } },
          })
        : reply({
            error: [],
            result: {
              XXBTZEUR: [[1767225600, '1', '1', '1', '50000', '1']],
              last: 1,
            },
          }),
    ) as unknown as typeof fetch;
    const q = await svc.kraken('xbteur');
    expect(q).toEqual({
      price: 54000.1,
      prevClose: 53000,
      history: [['2026-01-01', 50000]],
    });
  });

  const chart = (
    price: number,
    currency: string,
    ts: number[],
    closes: number[],
  ) => ({
    chart: {
      result: [
        {
          meta: { regularMarketPrice: price, currency },
          timestamp: ts,
          indicators: { quote: [{ close: closes }] },
        },
      ],
      error: null,
    },
  });
  // 2026-01-05 y 2026-01-12 (lunes)
  const W1 = 1767571200,
    W2 = 1768176000;

  it('convierte a euros un ETF que cotiza en dólares', async () => {
    global.fetch = jest.fn((url: string) => {
      const fx = url.includes('USDEUR%3DX') || url.includes('USDEUR=X');
      const daily = url.includes('range=5d');
      if (fx)
        return reply(
          daily
            ? chart(0.9, 'EUR', [W1, W2], [0.8, 0.85])
            : chart(0.9, 'EUR', [W1, W2], [0.8, 0.85]),
        );
      return reply(
        daily
          ? chart(110, 'USD', [W1, W2], [100, 105])
          : chart(110, 'USD', [W1, W2], [100, 105]),
      );
    }) as unknown as typeof fetch;
    const q = await svc.yahoo('VOO');
    expect(q.price).toBeCloseTo(99, 6); // 110 $ × 0,9
    expect(q.prevClose).toBeCloseTo(100 * 0.8, 6); // cierre anterior × cambio anterior
    expect(q.history).toEqual([
      ['2026-01-05', 80],
      ['2026-01-12', 89.25],
    ]);
    expect(q.convertedFrom).toBe('USD');
  });

  it('pasa los peniques a libras antes de convertir', async () => {
    global.fetch = jest.fn((url: string) =>
      reply(
        url.includes('GBPEUR')
          ? chart(1.2, 'EUR', [], [])
          : chart(500, 'GBp', [], []),
      ),
    ) as unknown as typeof fetch;
    const q = await svc.yahoo('VUSA.L');
    expect(q.price).toBeCloseTo(6, 6); // 500 p = 5 £ × 1,2
  });

  it('falla con un mensaje claro si no hay cambio de moneda', async () => {
    global.fetch = jest.fn((url: string) =>
      url.includes('EUR%3DX') || url.includes('EUR=X')
        ? Promise.resolve({
            ok: false,
            status: 404,
            json: () => Promise.resolve({}),
          })
        : reply(chart(10, 'USD', [], [])),
    ) as unknown as typeof fetch;
    await expect(svc.yahoo('VOO')).rejects.toThrow(/USD→EUR/);
  });
});

describe('parseEurostat', () => {
  it('ordena los meses y descarta los que no tienen valor', () => {
    const r = parseEurostat({
      value: { '0': 133.48, '2': 134.13 },
      dimension: {
        time: {
          category: { index: { '2026-10': 2, '2026-09': 0, '2026-08': 1 } },
        },
      },
    });
    expect(r.series).toEqual([
      ['2026-09', 133.48],
      ['2026-10', 134.13],
    ]);
  });
});
