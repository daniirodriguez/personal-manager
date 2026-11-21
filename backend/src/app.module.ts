import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductsModule } from './products/products.module';
import { MailModule } from './mail/mail.module';
import { JobsController } from './jobs/jobs.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MailModule,
    AuthModule,
    PrismaModule,
    ProductsModule,
  ],
  controllers: [AppController, JobsController],
  providers: [AppService],
})
export class AppModule {}
