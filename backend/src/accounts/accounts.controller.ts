import {
  Body,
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
import { AccountsService } from './accounts.service';
import {
  AccountDto,
  CardDto,
  HolderDto,
  ImportDto,
  LineDto,
  SecretQueryDto,
} from './dto/accounts.dto';

class UpdateHolderDto extends PartialType(HolderDto) {}
class UpdateLineDto extends PartialType(LineDto) {}
class UpdateCardDto extends PartialType(CardDto) {}
class UpdateAccountDto extends PartialType(AccountDto) {}

/** Cuentas, con contraseñas y tarjetas: solo para el administrador (también para leer). */
@AdminOnly()
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  overview() {
    return this.accounts.overview();
  }

  /** Un secreto descifrado, solo cuando se pide (mostrar o copiar). */
  @Get('secret')
  secret(@Query() query: SecretQueryDto) {
    return this.accounts.getSecret(query);
  }

  @Post('import')
  import(@Body() dto: ImportDto) {
    return this.accounts.import(dto);
  }

  @Post('holders') createHolder(@Body() dto: HolderDto) {
    return this.accounts.createHolder(dto);
  }
  @Patch('holders/:id') updateHolder(
    @Param('id') id: string,
    @Body() dto: UpdateHolderDto,
  ) {
    return this.accounts.updateHolder(id, dto);
  }
  @Delete('holders/:id') deleteHolder(@Param('id') id: string) {
    return this.accounts.deleteHolder(id);
  }

  @Post('lines') createLine(@Body() dto: LineDto) {
    return this.accounts.createLine(dto);
  }
  @Patch('lines/:id') updateLine(
    @Param('id') id: string,
    @Body() dto: UpdateLineDto,
  ) {
    return this.accounts.updateLine(id, dto);
  }
  @Delete('lines/:id') deleteLine(@Param('id') id: string) {
    return this.accounts.deleteLine(id);
  }

  @Post('cards') createCard(@Body() dto: CardDto) {
    return this.accounts.createCard(dto);
  }
  @Patch('cards/:id') updateCard(
    @Param('id') id: string,
    @Body() dto: UpdateCardDto,
  ) {
    return this.accounts.updateCard(id, dto);
  }
  @Delete('cards/:id') deleteCard(@Param('id') id: string) {
    return this.accounts.deleteCard(id);
  }

  @Post('items') createAccount(@Body() dto: AccountDto) {
    return this.accounts.createAccount(dto);
  }
  @Patch('items/:id') updateAccount(
    @Param('id') id: string,
    @Body() dto: UpdateAccountDto,
  ) {
    return this.accounts.updateAccount(id, dto);
  }
  @Delete('items/:id') deleteAccount(@Param('id') id: string) {
    return this.accounts.deleteAccount(id);
  }
}
