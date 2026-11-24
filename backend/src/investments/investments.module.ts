import { Module } from '@nestjs/common';
import { InvestmentsController } from './investments.controller';
import { InvestmentsService } from './investments.service';
import { PricesService } from './prices.service';
import { InflationService } from './inflation.service';

@Module({
  controllers: [InvestmentsController],
  providers: [InvestmentsService, PricesService, InflationService],
  exports: [InvestmentsService, PricesService],
})
export class InvestmentsModule {}
