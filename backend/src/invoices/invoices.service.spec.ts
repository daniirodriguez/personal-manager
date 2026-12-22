jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { InvoicesService, invoiceAmounts } from './invoices.service';

type Row = Record<string, unknown>;

describe('InvoicesService', () => {
  const env: Record<string, string> = {
    ISSUER_NAME: 'Emisor de prueba',
    ISSUER_TAX_ID: '00000000T',
    ISSUER_ADDRESS: 'Calle Falsa 1, 00000 Ciudad',
  };
  const config = { get: (key: string) => env[key] } as unknown as ConfigService;

  let products: Record<string, Row>;
  let invoices: Row[];
  let counters: Record<string, number>;
  let created: number;
  let service: InvoicesService;

  const product = (id: string, overrides: Row = {}): Row => ({
    id,
    name: `Producto ${id}`,
    sku: `SKU-${id}`,
    size: '42',
    status: 'VENDIDO',
    sellPrice: 121,
    sellDate: new Date('2026-11-05T00:00:00.000Z'),
    sellPlatform: 'Vinted',
    fiscalRegime: 'REBU',
    exportDestination: null,
    ...overrides,
  });

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-21T10:00:00.000Z'));
    products = { a: product('a') };
    invoices = [];
    created = 0;
    counters = { FS: 0, FG: 4 };
    const tx = {
      $queryRaw: jest.fn((strings: TemplateStringsArray, value: string) =>
        Promise.resolve(
          strings.join('').includes('InvoiceSeries')
            ? [{ lastNumber: counters[value] }]
            : products[value]
              ? [{ id: value }]
              : [],
        ),
      ),
      product: {
        findUniqueOrThrow: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(products[where.id]),
        ),
        update: jest.fn(
          ({ where, data }: { where: { id: string }; data: object }) => {
            products[where.id] = { ...products[where.id], ...data };
            return Promise.resolve(products[where.id]);
          },
        ),
        count: jest.fn(({ where }: { where: { invoiceLinkId: string } }) =>
          Promise.resolve(
            Object.values(products).filter(
              (p) => p.invoiceLinkId === where.invoiceLinkId,
            ).length,
          ),
        ),
      },
      invoiceSeries: {
        update: jest.fn(
          ({
            where,
            data,
          }: {
            where: { series: string };
            data: { lastNumber: unknown };
          }) => {
            counters[where.series] =
              typeof data.lastNumber === 'number'
                ? data.lastNumber
                : counters[where.series] + 1;
            return Promise.resolve({ lastNumber: counters[where.series] });
          },
        ),
      },
      saleInvoice: {
        findFirst: jest.fn(({ where }: { where: { productId: string } }) =>
          Promise.resolve(
            invoices.find((i) => i.productId === where.productId) ?? null,
          ),
        ),
        findUnique: jest.fn(
          ({ where }: { where: { id?: string; fullNumber?: string } }) =>
            Promise.resolve(
              invoices.find((i) =>
                where.fullNumber
                  ? i.fullNumber === where.fullNumber
                  : i.id === where.id,
              ) ?? null,
            ),
        ),
        delete: jest.fn(({ where }: { where: { id: string } }) => {
          invoices = invoices.filter((i) => i.id !== where.id);
          return Promise.resolve({});
        }),
        create: jest.fn(({ data }: { data: Row }) => {
          const row = { id: `inv-${++created}`, ...data };
          invoices.push(row);
          return Promise.resolve(row);
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
      saleInvoice: {
        findUnique: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(invoices.find((i) => i.id === where.id) ?? null),
        ),
        update: jest.fn(({ data }: { data: Row }) => Promise.resolve(data)),
      },
    };
    service = new InvoicesService(prisma as unknown as PrismaService, config);
  });
  afterEach(() => jest.useRealTimers());

  it('emite una simplificada REBU con la serie FS, sin desglose de IVA', async () => {
    const invoice = await service.issue({
      productId: 'a',
      type: 'SIMPLIFICADA',
    });
    expect(invoice).toMatchObject({
      fullNumber: 'FS-0001',
      total: 121,
      fiscalRegime: 'REBU',
      vatRate: null,
      vatAmount: null,
      buyerName: null,
      issuerTaxId: '00000000T',
      platform: 'Vinted',
    });
    expect(invoice.issueDate.toISOString().slice(0, 10)).toBe('2026-11-21');
    expect(invoice.operationDate.toISOString().slice(0, 10)).toBe('2026-11-05');
  });

  it('la completa sigue la serie FG y guarda los datos del comprador', async () => {
    const invoice = await service.issue({
      productId: 'a',
      type: 'COMPLETA',
      buyer: {
        name: 'Tienda SL',
        taxId: 'b12345678',
        address: 'Calle 2',
        country: 'España',
      },
    });
    expect(invoice).toMatchObject({
      fullNumber: 'FG-0005',
      buyerTaxId: 'B12345678',
    });
  });

  it('desglosa el IVA en régimen general', () => {
    expect(invoiceAmounts(121, 'GENERAL_21')).toEqual({
      vatRate: 21,
      baseAmount: 100,
      vatAmount: 21,
    });
    expect(invoiceAmounts(110, 'GENERAL_10')).toEqual({
      vatRate: 10,
      baseAmount: 100,
      vatAmount: 10,
    });
    expect(invoiceAmounts(50, 'EXPORTACION')).toEqual({
      vatRate: 0,
      baseAmount: 50,
      vatAmount: 0,
    });
  });

  describe('artículos incluidos en otra factura', () => {
    it('incluye otro artículo vendido y le pone el régimen de la factura', async () => {
      products.b = product('b', { fiscalRegime: null });
      const invoice = await service.issue({
        productId: 'a',
        type: 'SIMPLIFICADA',
      });
      await service.linkProduct(invoice.id as string, 'b');
      expect(products.b).toMatchObject({
        invoiceLinkId: invoice.id,
        fiscalRegime: 'REBU',
      });
      // Ya no se le puede hacer una factura propia.
      await expect(
        service.issue({ productId: 'b', type: 'SIMPLIFICADA' }),
      ).rejects.toThrow(/incluida en la factura/);
    });

    it('no incluye el artículo principal, uno no vendido ni uno con factura propia', async () => {
      const invoice = await service.issue({
        productId: 'a',
        type: 'SIMPLIFICADA',
      });
      await expect(
        service.linkProduct(invoice.id as string, 'a'),
      ).rejects.toThrow(/principal/);
      products.c = product('c', { status: 'DISPONIBLE' });
      await expect(
        service.linkProduct(invoice.id as string, 'c'),
      ).rejects.toThrow(/no está vendido/);
      products.d = product('d');
      await service.issue({ productId: 'd', type: 'SIMPLIFICADA' });
      await expect(
        service.linkProduct(invoice.id as string, 'd'),
      ).rejects.toThrow(/propia factura/);
    });
  });

  it('la venta se queda con el régimen de su factura', async () => {
    products.a = product('a', { fiscalRegime: null });
    await service.issue({
      productId: 'a',
      type: 'SIMPLIFICADA',
      fiscalRegime: 'GENERAL_21',
    });
    expect(products.a.fiscalRegime).toBe('GENERAL_21');
  });

  it('no factura una venta «No apto» (personal)', async () => {
    products.a = product('a', { fiscalRegime: 'NO_APTO' });
    await expect(
      service.issue({ productId: 'a', type: 'SIMPLIFICADA' }),
    ).rejects.toThrow(/No apto/);
  });

  it('usa el régimen indicado si el producto no lo tiene (p. ej. efectivo)', async () => {
    products.a = product('a', { fiscalRegime: null, sellPlatform: 'Efectivo' });
    await expect(
      service.issue({ productId: 'a', type: 'SIMPLIFICADA' }),
    ).rejects.toThrow(/régimen/);
    const invoice = await service.issue({
      productId: 'a',
      type: 'SIMPLIFICADA',
      fiscalRegime: 'REBU',
    });
    expect(invoice).toMatchObject({
      fiscalRegime: 'REBU',
      paymentMethod: 'Efectivo',
      platform: null,
    });
  });

  it.each([
    ['no vendido', { status: 'DISPONIBLE' }, /no está vendido/],
    ['sin precio', { sellPrice: null }, /precio o fecha/],
    [
      'intracomunitaria simplificada',
      { fiscalRegime: 'INTRACOMUNITARIA' },
      /factura completa/,
    ],
  ])('rechaza: %s', async (_, overrides, error) => {
    products.a = product('a', overrides);
    await expect(
      service.issue({ productId: 'a', type: 'SIMPLIFICADA' }),
    ).rejects.toThrow(error);
    expect(counters.FS).toBe(0);
  });

  it('la completa exige comprador', async () => {
    await expect(
      service.issue({ productId: 'a', type: 'COMPLETA' }),
    ).rejects.toThrow(/comprador/);
  });

  it('no emite dos facturas para la misma venta', async () => {
    await service.issue({ productId: 'a', type: 'SIMPLIFICADA' });
    await expect(
      service.issue({ productId: 'a', type: 'SIMPLIFICADA' }),
    ).rejects.toThrow(/ya tiene la factura FS-0001/);
  });

  it('el lote numera por orden de fecha de venta', async () => {
    products = {
      tarde: product('tarde', {
        sellDate: new Date('2026-11-10T00:00:00.000Z'),
      }),
      pronto: product('pronto', {
        sellDate: new Date('2026-10-02T00:00:00.000Z'),
      }),
    };
    const result = await service.issueBatch({
      items: [{ productId: 'tarde' }, { productId: 'pronto' }],
    });
    expect(result.map((i) => [i.productId, i.fullNumber])).toEqual([
      ['pronto', 'FS-0001'],
      ['tarde', 'FS-0002'],
    ]);
  });

  it('el lote emite simplificadas y completas, cada una en su serie', async () => {
    const buyer = {
      name: 'Tienda SL',
      taxId: 'b12345678',
      address: 'Calle Mayor 1, 28001 Madrid',
      country: 'España',
    };
    products = {
      fs: product('fs', { sellDate: new Date('2026-10-02T00:00:00.000Z') }),
      fg: product('fg', {
        sellDate: new Date('2026-10-05T00:00:00.000Z'),
        fiscalRegime: 'GENERAL_21',
      }),
      fg2: product('fg2', {
        sellDate: new Date('2026-10-01T00:00:00.000Z'),
        fiscalRegime: 'INTRACOMUNITARIA',
      }),
    };
    const result = await service.issueBatch({
      items: [
        { productId: 'fs' },
        { productId: 'fg', type: 'COMPLETA', buyer },
        { productId: 'fg2', type: 'COMPLETA', buyer },
      ],
    });
    expect(result.map((i) => [i.productId, i.fullNumber])).toEqual([
      ['fg2', 'FG-0005'],
      ['fs', 'FS-0001'],
      ['fg', 'FG-0006'],
    ]);
    expect(result[2]).toMatchObject({
      buyerName: 'Tienda SL',
      buyerTaxId: 'B12345678',
    });
  });

  it('el lote no emite nada si una completa no tiene comprador', async () => {
    products = { fs: product('fs'), fg: product('fg') };
    await expect(
      service.issueBatch({
        items: [{ productId: 'fs' }, { productId: 'fg', type: 'COMPLETA' }],
      }),
    ).rejects.toThrow(/datos del comprador/);
  });

  describe('factura hecha a mano', () => {
    const buyer = {
      name: 'Tienda SL',
      taxId: 'B12345678',
      address: 'Calle Mayor 1, 28001 Madrid',
      country: 'España',
    };
    const manual = (overrides: Record<string, unknown> = {}) =>
      service.registerManual({
        productId: 'a',
        type: 'COMPLETA',
        buyer,
        fiscalRegime: 'GENERAL_21',
        number: 6,
        issueDate: '2026-12-02',
        operationDate: '2026-12-01',
        ...overrides,
      });

    it('se registra con su número y sus fechas, y la serie sigue desde él', async () => {
      const inv = await manual({ total: 242 });
      expect(inv).toMatchObject({
        fullNumber: 'FG-0006',
        total: 242,
        baseAmount: 200,
        vatAmount: 42,
      });
      expect(inv.issueDate).toEqual(new Date('2026-12-02T00:00:00.000Z'));
      expect(counters.FG).toBe(6);
      products.b = product('b');
      const next = await service.issue({
        productId: 'b',
        type: 'COMPLETA',
        buyer,
      });
      expect(next.fullNumber).toBe('FG-0007');
    });

    it('un número antiguo no hace retroceder la serie', async () => {
      await manual({ number: 2 });
      expect(counters.FG).toBe(4);
    });

    it('no deja repetir un número ni poner la operación después de la expedición', async () => {
      await manual();
      products.b = product('b');
      await expect(manual({ productId: 'b' })).rejects.toThrow(
        /FG-0006 ya existe/,
      );
      await expect(
        manual({ productId: 'b', number: 9, operationDate: '2026-12-05' }),
      ).rejects.toThrow(/no puede ser posterior/);
    });
  });

  it('el PDF solo se guarda una vez y con su ruta', async () => {
    const invoice = await service.issue({
      productId: 'a',
      type: 'SIMPLIFICADA',
    });
    const path = `ventas/FS-0001-${invoice.id}.pdf`;
    await expect(
      service.setPdf(invoice.id, 'ventas/FS-0001.pdf'),
    ).rejects.toThrow(path);
    await expect(service.setPdf(invoice.id, path)).resolves.toMatchObject({
      pdfPath: path,
    });
    invoices[0].pdfPath = path;
    await expect(service.setPdf(invoice.id, path)).rejects.toThrow(
      /ya tiene su PDF/,
    );
  });

  describe('borrar', () => {
    beforeEach(async () => {
      products.b = product('b');
      await service.issue({ productId: 'a', type: 'SIMPLIFICADA' }); // FS-0001
      await service.issue({ productId: 'b', type: 'SIMPLIFICADA' }); // FS-0002
    });

    it('la última de la serie libera su número', async () => {
      const result = await service.remove('inv-2');
      expect(result).toMatchObject({
        fullNumber: 'FS-0002',
        numberReused: true,
      });
      expect(counters.FS).toBe(1);
      const again = await service.issue({
        productId: 'b',
        type: 'SIMPLIFICADA',
      });
      expect(again.fullNumber).toBe('FS-0002');
    });

    it('una que no es la última deja hueco y lo avisa', async () => {
      const result = await service.remove('inv-1');
      expect(result).toMatchObject({
        fullNumber: 'FS-0001',
        numberReused: false,
        lastNumber: 'FS-0002',
      });
      expect(counters.FS).toBe(2);
    });
  });

  it('sin datos del emisor no emite nada', async () => {
    const saved = env.ISSUER_TAX_ID;
    delete env.ISSUER_TAX_ID;
    try {
      expect(() => service.issuer()).toThrow(/ISSUER_TAX_ID/);
      await expect(
        service.issue({ productId: 'a', type: 'SIMPLIFICADA' }),
      ).rejects.toThrow(/ISSUER_TAX_ID/);
    } finally {
      env.ISSUER_TAX_ID = saved;
    }
  });
});
