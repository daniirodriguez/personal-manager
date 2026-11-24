import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { IsIn } from 'class-validator';
import { AdminOnly } from '../auth/admin-only.decorator';
import { PN_INCLUDES, type PnIncludes, WealthService } from './wealth.service';

class YearIncludesDto {
  @IsIn(PN_INCLUDES) includes: PnIncludes;
}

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
  /** Recalcula todos los años importados de la hoja PN. */
  @Post('years/rebuild') rebuild() {
    return this.wealth.rebuildYears();
  }
  /** Indica qué incluía la cifra de PN de un año y lo recalcula. */
  @Patch('years/:year') setYear(
    @Param('year', ParseIntPipe) year: number,
    @Body() dto: YearIncludesDto,
  ) {
    return this.wealth.rebuildYears(year, dto.includes);
  }
}
