import { Module } from '@nestjs/common';
import { ProductsService } from './products.service';
import { ProductsController } from './products.controller';
import { ReturnRemindersService } from './return-reminders.service';

@Module({
  controllers: [ProductsController],
  providers: [ProductsService, ReturnRemindersService],
})
export class ProductsModule {}
