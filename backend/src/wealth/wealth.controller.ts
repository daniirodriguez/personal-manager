import { Controller, Get, Post } from '@nestjs/common';
import { AdminOnly } from '../auth/admin-only.decorator';
import { WealthService } from './wealth.service';

@AdminOnly()
@Controller('wealth')
export class WealthController {
  constructor(private readonly wealth: WealthService) {}

  @Get() overview() {
    return this.wealth.overview();
  }
  @Post('snapshot') snapshot() {
    return this.wealth.takeSnapshot();
  }
}
