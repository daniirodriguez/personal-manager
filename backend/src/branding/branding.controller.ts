import { Body, Controller, Delete, Get, Put, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AdminOnly } from '../auth/admin-only.decorator';
import { Public } from '../auth/public.decorator';
import { LogoDto } from './branding.dto';
import { BrandingService } from './branding.service';

/**
 * Logo de la app. Verlo es público (sale en la pantalla de acceso y en el icono
 * de la pestaña); cambiarlo o quitarlo, solo el administrador.
 */
@Controller('branding')
export class BrandingController {
  constructor(private readonly branding: BrandingService) {}

  @Public()
  @Get()
  info() {
    return this.branding.info();
  }

  @Public()
  @Get('logo')
  async logo(@Res() res: Response) {
    const logo = await this.branding.logo();
    res.set({
      'Content-Type': logo.mime,
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(Buffer.from(logo.data));
  }

  @AdminOnly()
  @Put('logo')
  setLogo(@Body() dto: LogoDto) {
    return this.branding.setLogo(dto);
  }

  @AdminOnly()
  @Delete('logo')
  deleteLogo() {
    return this.branding.deleteLogo();
  }
}
