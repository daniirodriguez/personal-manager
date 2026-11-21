import { BadRequestException } from '@nestjs/common';
import { PurchaseFiscalRegime } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';

describe('ProductsService purchase taxation', () => {
  const product = {
    id: 'product-1',
    returnEligible: false,
    receivedDate: null,
    returnWindowDays: null,
    purchaseFiscalRegime: PurchaseFiscalRegime.CUSTOM_VAT,
    purchaseVatRate: 10,
  };
  const input: CreateProductDto = {
    name: 'Product',
    sku: 'SKU',
    size: '42',
    location: 'CASA',
    purchasePrice: 121,
  };
  let service: ProductsService;
  let prisma: {
    product: { create: jest.Mock; update: jest.Mock; findUnique: jest.Mock };
    saleInvoice: { findFirst: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      saleInvoice: { findFirst: jest.fn().mockResolvedValue(null) },
      product: {
        create: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        findUnique: jest.fn().mockResolvedValue(product),
      },
    };
    service = new ProductsService(prisma as unknown as PrismaService);
  });

  it.each(Object.values(PurchaseFiscalRegime))(
    'persists %s without changing the amount paid',
    async (regime) => {
      const result = await service.create({
        ...input,
        purchaseFiscalRegime: regime,
        purchaseVatRate: regime === 'CUSTOM_VAT' ? 7.5 : null,
      });
      expect(result).toMatchObject({
        purchasePrice: 121,
        purchaseFiscalRegime: regime,
        purchaseVatRate: regime === 'CUSTOM_VAT' ? 7.5 : null,
      });
    },
  );

  it.each([undefined, null, -1, 101, NaN, Infinity])(
    'rejects invalid custom rate %s',
    async (rate) => {
      await expect(
        service.create({
          ...input,
          purchaseFiscalRegime: 'CUSTOM_VAT',
          purchaseVatRate: rate,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.product.create).not.toHaveBeenCalled();
    },
  );

  it('keeps legacy products without an assigned purchase regime', async () => {
    const result = await service.create(input);
    expect(result.purchaseFiscalRegime).toBeUndefined();
    expect(result.purchaseVatRate).toBeUndefined();
  });

  it('preserves tax fields on unrelated partial updates', async () => {
    await service.update(product.id, { name: 'Updated' });
    const data = prisma.product.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('purchaseFiscalRegime');
    expect(data).not.toHaveProperty('purchaseVatRate');
  });

  it('updates only the custom rate, keeping the stored regime', async () => {
    const result = await service.update(product.id, { purchaseVatRate: 5 });
    expect(result).toMatchObject({
      purchaseFiscalRegime: 'CUSTOM_VAT',
      purchaseVatRate: 5,
    });
  });

  it('clears an obsolete custom rate when changing regime', async () => {
    const result = await service.update(product.id, {
      purchaseFiscalRegime: 'VAT_0',
    });
    expect(result).toMatchObject({
      purchaseFiscalRegime: 'VAT_0',
      purchaseVatRate: null,
    });
  });

  it('clears the purchase regime and rate explicitly', async () => {
    const result = await service.update(product.id, {
      purchaseFiscalRegime: null,
    });
    expect(result).toMatchObject({
      purchaseFiscalRegime: null,
      purchaseVatRate: null,
    });
  });

  it('rejects clearing the rate while keeping a custom regime', async () => {
    await expect(
      service.update(product.id, { purchaseVatRate: null }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });
});

describe('ProductsService reservation release date', () => {
  const originalDate = new Date('2027-01-20T00:00:00Z');
  let service: ProductsService;
  let prisma: {
    product: { create: jest.Mock; update: jest.Mock; findUnique: jest.Mock };
    saleInvoice: { findFirst: jest.Mock };
  };
  beforeEach(() => {
    prisma = {
      saleInvoice: { findFirst: jest.fn().mockResolvedValue(null) },
      product: {
        create: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        findUnique: jest.fn().mockResolvedValue({
          id: 'reserved',
          status: 'RESERVA',
          returnEligible: false,
          reservationReleaseDate: originalDate,
        }),
      },
    };
    service = new ProductsService(prisma as unknown as PrismaService);
  });

  it('persists a new reservation date as a calendar date', async () => {
    const result = await service.create({
      name: 'Product',
      sku: 'SKU',
      size: 'OS',
      location: 'CASA',
      purchasePrice: 100,
      status: 'RESERVA',
      reservationReleaseDate: '2027-01-20',
    });
    expect(result.reservationReleaseDate).toEqual(originalDate);
    expect(result.reservationReminder20SentAt).toBeNull();
  });

  it('resets the reminder when the release date changes', async () => {
    const result = await service.update('reserved', {
      reservationReleaseDate: '2027-02-01',
    });
    expect(result.reservationReleaseDate).toEqual(
      new Date('2027-02-01T00:00:00Z'),
    );
    expect(result.reservationReminder20SentAt).toBeNull();
  });

  it('does not reset the reminder when saving the same date', async () => {
    const result = await service.update('reserved', {
      reservationReleaseDate: '2027-01-20T00:00:00Z',
    });
    expect(result).not.toHaveProperty('reservationReminder20SentAt');
  });

  it('preserves reservation data on unrelated edits or status changes', async () => {
    const result = await service.update('reserved', { status: 'DISPONIBLE' });
    expect(result).not.toHaveProperty('reservationReleaseDate');
    expect(result).not.toHaveProperty('reservationReminder20SentAt');
  });

  it('allows clearing the release date and reminder', async () => {
    const result = await service.update('reserved', {
      reservationReleaseDate: null,
    });
    expect(result.reservationReleaseDate).toBeNull();
    expect(result.reservationReminder20SentAt).toBeNull();
  });
});

describe('ProductsService reembolso de devoluciones', () => {
  const product = {
    id: 'p-1',
    returnEligible: false,
    receivedDate: null,
    returnWindowDays: null,
  };
  let service: ProductsService;
  let prisma: {
    product: { update: jest.Mock; findUnique: jest.Mock };
    saleInvoice: { findFirst: jest.Mock };
  };

  const setup = (current: Record<string, unknown>) => {
    prisma = {
      saleInvoice: { findFirst: jest.fn().mockResolvedValue(null) },
      product: {
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        findUnique: jest.fn().mockResolvedValue({ ...product, ...current }),
      },
    };
    service = new ProductsService(prisma as unknown as PrismaService);
  };

  it('deja el reembolso pendiente al pasar a devolución', async () => {
    setup({ status: 'VENDIDO', isCollected: true });
    const result = await service.update(product.id, { status: 'DEVOLUCION' });
    expect(result).toMatchObject({ status: 'DEVOLUCION', isCollected: false });
  });

  it('respeta el reembolso indicado al pasar a devolución', async () => {
    setup({ status: 'DISPONIBLE', isCollected: false });
    const result = await service.update(product.id, {
      status: 'DEVOLUCION',
      isCollected: true,
    });
    expect(result).toMatchObject({ status: 'DEVOLUCION', isCollected: true });
  });

  it('permite marcar el reembolso recibido en una devolución abierta', async () => {
    setup({ status: 'DEVOLUCION', isCollected: false });
    const result = await service.update(product.id, { isCollected: true });
    expect(result).toMatchObject({ isCollected: true });
  });

  it('no toca el reembolso si la devolución ya estaba abierta', async () => {
    setup({ status: 'DEVOLUCION', isCollected: true });
    await service.update(product.id, {
      name: 'Otro nombre',
      status: 'DEVOLUCION',
    });
    expect(prisma.product.update.mock.calls[0][0].data).not.toHaveProperty(
      'isCollected',
    );
  });
});

describe('ProductsService con factura emitida', () => {
  const sold = {
    id: 'p-1',
    status: 'VENDIDO',
    sellPrice: 150,
    sellDate: new Date('2026-11-05T00:00:00.000Z'),
    fiscalRegime: 'REBU',
    returnEligible: false,
    receivedDate: null,
    returnWindowDays: null,
  };
  let prisma: {
    product: { update: jest.Mock; findUnique: jest.Mock; delete: jest.Mock };
    saleInvoice: { findFirst: jest.Mock };
  };
  let service: ProductsService;

  beforeEach(() => {
    prisma = {
      saleInvoice: {
        findFirst: jest.fn().mockResolvedValue({ fullNumber: 'FS-0001' }),
      },
      product: {
        update: jest
          .fn()
          .mockImplementation(({ data }) => Promise.resolve(data)),
        findUnique: jest.fn().mockResolvedValue(sold),
        delete: jest.fn(),
      },
    };
    service = new ProductsService(prisma as unknown as PrismaService);
  });

  it.each([
    ['deshacer la venta', { status: 'DISPONIBLE' as const, sellPrice: null }],
    ['cambiar el precio', { sellPrice: 140 }],
    ['cambiar la fecha', { sellDate: '2026-11-06T00:00:00.000Z' }],
    ['cambiar el régimen', { fiscalRegime: 'GENERAL_21' as const }],
  ])('no deja %s', async (_, dto) => {
    await expect(service.update(sold.id, dto)).rejects.toThrow(
      /factura FS-0001 emitida/,
    );
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('deja guardar la ficha con los mismos datos de venta y otros cambios', async () => {
    await service.update(sold.id, {
      name: 'Nombre corregido',
      status: 'VENDIDO',
      sellPrice: 150,
      sellDate: '2026-11-05T00:00:00.000Z',
      fiscalRegime: 'REBU',
      isCollected: true,
    });
    expect(prisma.product.update).toHaveBeenCalledTimes(1);
  });

  it('compara la fecha de venta por día (ventas guardadas a las 23:00 UTC)', async () => {
    prisma.product.findUnique.mockResolvedValue({
      ...sold,
      sellDate: new Date('2026-11-05T23:00:00.000Z'),
    });
    await service.update(sold.id, { sellDate: '2026-11-05T00:00:00.000Z' });
    expect(prisma.product.update).toHaveBeenCalledTimes(1);
  });

  it('no deja borrar el producto', async () => {
    await expect(service.remove(sold.id)).rejects.toThrow(/FS-0001/);
    expect(prisma.product.delete).not.toHaveBeenCalled();
  });
});
