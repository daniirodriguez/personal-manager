import { BadRequestException } from '@nestjs/common';
import { PurchaseFiscalRegime } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';

describe('ProductsService purchase taxation', () => {
  const product = {
    id: 'product-1', returnEligible: false, receivedDate: null, returnWindowDays: null,
    purchaseFiscalRegime: PurchaseFiscalRegime.CUSTOM_VAT, purchaseVatRate: 10,
  };
  const input: CreateProductDto = {
    name: 'Product', sku: 'SKU', size: '42', location: 'CASA', purchasePrice: 121,
  };
  let service: ProductsService;
  let prisma: { product: { create: jest.Mock; update: jest.Mock; findUnique: jest.Mock } };

  beforeEach(() => {
    prisma = { product: {
      create: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
      update: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
      findUnique: jest.fn().mockResolvedValue(product),
    } };
    service = new ProductsService(prisma as unknown as PrismaService);
  });

  it.each(Object.values(PurchaseFiscalRegime))('persists %s without changing the amount paid', async (regime) => {
    const result = await service.create({ ...input, purchaseFiscalRegime: regime,
      purchaseVatRate: regime === 'CUSTOM_VAT' ? 7.5 : null });
    expect(result).toMatchObject({ purchasePrice: 121, purchaseFiscalRegime: regime,
      purchaseVatRate: regime === 'CUSTOM_VAT' ? 7.5 : null });
  });

  it.each([undefined, null, -1, 101, NaN, Infinity])('rejects invalid custom rate %s', async (rate) => {
    await expect(service.create({ ...input, purchaseFiscalRegime: 'CUSTOM_VAT', purchaseVatRate: rate }))
      .rejects.toThrow(BadRequestException);
    expect(prisma.product.create).not.toHaveBeenCalled();
  });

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
    expect(result).toMatchObject({ purchaseFiscalRegime: 'CUSTOM_VAT', purchaseVatRate: 5 });
  });

  it('clears an obsolete custom rate when changing regime', async () => {
    const result = await service.update(product.id, { purchaseFiscalRegime: 'VAT_0' });
    expect(result).toMatchObject({ purchaseFiscalRegime: 'VAT_0', purchaseVatRate: null });
  });

  it('clears the purchase regime and rate explicitly', async () => {
    const result = await service.update(product.id, { purchaseFiscalRegime: null });
    expect(result).toMatchObject({ purchaseFiscalRegime: null, purchaseVatRate: null });
  });

  it('rejects clearing the rate while keeping a custom regime', async () => {
    await expect(service.update(product.id, { purchaseVatRate: null })).rejects.toThrow(BadRequestException);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });
});
