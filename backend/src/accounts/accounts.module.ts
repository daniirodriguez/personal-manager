import { Module } from '@nestjs/common';
import { AccountsController } from './accounts.controller';
import { AccountsService } from './accounts.service';
import { VaultService } from './vault.service';

@Module({
  controllers: [AccountsController],
  providers: [AccountsService, VaultService],
})
export class AccountsModule {}
