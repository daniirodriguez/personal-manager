import { Module } from '@nestjs/common';
import { ProductsService } from './products.service';
import { ProductsController } from './products.controller';
import { ReturnRemindersService } from './return-reminders.service';
import { ReservationRemindersService } from './reservation-reminders.service';

@Module({
  controllers: [ProductsController],
  providers: [
    ProductsService,
    ReturnRemindersService,
    ReservationRemindersService,
  ],
  exports: [ReturnRemindersService, ReservationRemindersService],
})
export class ProductsModule {}
