import { Module } from '@nestjs/common';
import { InvestmentsModule } from '../investments/investments.module';
import { WealthController } from './wealth.controller';
import { WealthService } from './wealth.service';

@Module({
  imports: [InvestmentsModule],
  controllers: [WealthController],
  providers: [WealthService],
  exports: [WealthService],
})
export class WealthModule {}
