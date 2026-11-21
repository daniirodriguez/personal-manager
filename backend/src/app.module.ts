import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductsModule } from './products/products.module';
import { MailModule } from './mail/mail.module';
import { JobsController } from './jobs/jobs.controller';
import { InvoicesModule } from './invoices/invoices.module';
import { AccountsModule } from './accounts/accounts.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MailModule,
    AuthModule,
    PrismaModule,
    ProductsModule,
    InvoicesModule,
    AccountsModule,
  ],
  controllers: [AppController, JobsController],
  providers: [AppService],
})
export class AppModule {}
