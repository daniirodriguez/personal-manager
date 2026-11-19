import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { Public } from './auth/public.decorator';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // Única ruta sin token: sirve de comprobación de salud para Render
  // y para cualquier monitor externo. No devuelve datos.
  @Public()
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
