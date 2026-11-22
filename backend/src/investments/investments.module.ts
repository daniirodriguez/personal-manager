import { Module } from '@nestjs/common';
import { InvestmentsController } from './investments.controller';
import { InvestmentsService } from './investments.service';
import { PricesService } from './prices.service';

@Module({
  controllers: [InvestmentsController],
  providers: [InvestmentsService, PricesService],
  exports: [InvestmentsService],
})
export class InvestmentsModule {}
