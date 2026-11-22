jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

import { position } from './investments.service';
import { PricesService } from './prices.service';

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

  it('rechaza símbolos de Yahoo que no cotizan en euros', async () => {
    global.fetch = jest.fn(() =>
      reply({
        chart: {
          result: [
            {
              meta: { regularMarketPrice: 10, currency: 'USD' },
              timestamp: [],
              indicators: { quote: [{ close: [] }] },
            },
          ],
          error: null,
        },
      }),
    ) as unknown as typeof fetch;
    await expect(svc.yahoo('VOO')).rejects.toThrow(/USD/);
  });
});
