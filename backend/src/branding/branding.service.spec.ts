jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import { BrandingService, sniffImage } from './branding.service';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);

describe('sniffImage', () => {
  it('reconoce PNG y JPEG por sus primeros bytes', () => {
    expect(sniffImage(PNG)).toBe('image/png');
    expect(sniffImage(JPG)).toBe('image/jpeg');
    expect(sniffImage(Buffer.from('<svg>'))).toBeNull();
  });
});

describe('BrandingService.setLogo', () => {
  const prisma = {
    appAsset: {
      upsert: jest.fn(),
      findUnique: jest
        .fn()
        .mockResolvedValue({ mime: 'image/png', updatedAt: new Date(0) }),
    },
  };
  const svc = new BrandingService(prisma as unknown as PrismaService);

  it('guarda un PNG válido', async () => {
    await svc.setLogo({ mime: 'image/png', data: PNG.toString('base64') });
    expect(prisma.appAsset.upsert).toHaveBeenCalled();
  });

  it('rechaza que el tipo declarado no coincida con el archivo', async () => {
    await expect(
      svc.setLogo({ mime: 'image/png', data: JPG.toString('base64') }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza un archivo de más de 512 KB', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(512 * 1024)]);
    await expect(
      svc.setLogo({ mime: 'image/png', data: big.toString('base64') }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
