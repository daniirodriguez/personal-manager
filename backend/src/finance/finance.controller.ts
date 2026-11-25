import {
  Body,
  Put,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import { AdminOnly } from '../auth/admin-only.decorator';
import {
  CategoryDto,
  DebtDto,
  DebtPaymentDto,
  EntryDto,
  FinAccountDto,
  FinanceImportDto,
  MonthQueryDto,
  TrackingDto,
} from './finance.dto';
import { FinanceService } from './finance.service';

class UpdateAccountDto extends PartialType(FinAccountDto) {}
class UpdateCategoryDto extends PartialType(CategoryDto) {}
class UpdateEntryDto extends PartialType(EntryDto) {}
class UpdateDebtDto extends PartialType(DebtDto) {}

/** Finanzas personales: solo el administrador. */
@AdminOnly()
@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get() overview(@Query() q: MonthQueryDto) {
    return this.finance.overview(q.month);
  }
  @Put('tracking') setTracking(@Body() dto: TrackingDto) {
    return this.finance.setTracking(dto);
  }
  @Delete('tracking') clearTracking() {
    return this.finance.clearTracking();
  }
  @Post('import') import(@Body() dto: FinanceImportDto) {
    return this.finance.import(dto);
  }

  @Post('accounts') createAccount(@Body() dto: FinAccountDto) {
    return this.finance.createAccount(dto);
  }
  @Patch('accounts/:id') updateAccount(
    @Param('id') id: string,
    @Body() dto: UpdateAccountDto,
  ) {
    return this.finance.updateAccount(id, dto);
  }
  @Delete('accounts/:id') deleteAccount(@Param('id') id: string) {
    return this.finance.deleteAccount(id);
  }

  @Post('categories') createCategory(@Body() dto: CategoryDto) {
    return this.finance.createCategory(dto);
  }
  @Patch('categories/:id') updateCategory(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.finance.updateCategory(id, dto);
  }
  @Delete('categories/:id') deleteCategory(@Param('id') id: string) {
    return this.finance.deleteCategory(id);
  }

  @Post('entries') createEntry(@Body() dto: EntryDto) {
    return this.finance.createEntry(dto);
  }
  @Patch('entries/:id') updateEntry(
    @Param('id') id: string,
    @Body() dto: UpdateEntryDto,
  ) {
    return this.finance.updateEntry(id, dto);
  }
  @Delete('entries/:id') deleteEntry(@Param('id') id: string) {
    return this.finance.deleteEntry(id);
  }

  @Post('debts') createDebt(@Body() dto: DebtDto) {
    return this.finance.createDebt(dto);
  }
  @Patch('debts/:id') updateDebt(
    @Param('id') id: string,
    @Body() dto: UpdateDebtDto,
  ) {
    return this.finance.updateDebt(id, dto);
  }
  @Delete('debts/:id') deleteDebt(@Param('id') id: string) {
    return this.finance.deleteDebt(id);
  }
  @Post('debts/:id/payments') addPayment(
    @Param('id') id: string,
    @Body() dto: DebtPaymentDto,
  ) {
    return this.finance.addPayment(id, dto);
  }
  @Delete('payments/:id') deletePayment(@Param('id') id: string) {
    return this.finance.deletePayment(id);
  }
}
