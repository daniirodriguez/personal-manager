import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LOGO_MAX_BYTES, LogoDto } from './branding.dto';

const LOGO_KEY = 'logo';

/** Comprueba por los primeros bytes que el archivo es de verdad un PNG o un JPEG. */
export function sniffImage(bytes: Buffer): 'image/png' | 'image/jpeg' | null {
  if (
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg';
  return null;
}

/** Logo de la app: se sube desde la web y se guarda en la base de datos. */
@Injectable()
export class BrandingService {
  constructor(private readonly prisma: PrismaService) {}

  async info() {
    const logo = await this.prisma.appAsset.findUnique({
      where: { key: LOGO_KEY },
      select: { mime: true, updatedAt: true },
    });
    return {
      logo: logo ? { mime: logo.mime, updatedAt: logo.updatedAt } : null,
    };
  }

  async logo() {
    const logo = await this.prisma.appAsset.findUnique({
      where: { key: LOGO_KEY },
    });
    if (!logo) throw new NotFoundException('No hay logo subido.');
    return logo;
  }

  async setLogo(dto: LogoDto) {
    const data = Buffer.from(dto.data, 'base64');
    if (!data.length || data.length > LOGO_MAX_BYTES)
      throw new BadRequestException('El logo debe ocupar como mucho 512 KB.');
    const real = sniffImage(data);
    if (!real || real !== dto.mime)
      throw new BadRequestException('El logo debe ser una imagen PNG o JPEG.');
    await this.prisma.appAsset.upsert({
      where: { key: LOGO_KEY },
      create: { key: LOGO_KEY, mime: real, data },
      update: { mime: real, data },
    });
    return this.info();
  }

  async deleteLogo() {
    await this.prisma.appAsset.deleteMany({ where: { key: LOGO_KEY } });
    return { deleted: true };
  }
}
