
import {
  Injectable,
  Logger,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import * as nodemailer from 'nodemailer';

@Injectable()
export class ReturnRemindersService {
  private readonly logger = new Logger(ReturnRemindersService.name);
  private readonly transporter;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.transporter = nodemailer.createTransport({
      host: this.config.get<string>('SMTP_HOST'),
      port: Number(this.config.get<string>('SMTP_PORT') ?? 465),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      auth: {
        user: this.config.get<string>('SMTP_USER'),
        pass: this.config.get<string>('SMTP_PASSWORD')?.replace(/\s+/g, ''),
      },
    });
  }

  @Cron('0 0 9 * * *', {
    timeZone: 'Europe/Madrid',
  })
  async checkReturnDeadlines() {
    this.logger.log('Revisando plazos de devolución...');

    const now = new Date();
    const today = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );

    const products = await this.prisma.product.findMany({
      where: {
        returnEligible: true,
        returnDeadline: { not: null },
        status: { not: 'VENDIDO' },
      },
    });

    for (const product of products) {
      if (!product.returnDeadline) continue;

      const deadline = new Date(product.returnDeadline);

      const today = new Date();
      const daysRemaining = this.getDaysRemaining(deadline, today);

      const deadlineDay = new Date(
      deadline.getFullYear(),
      deadline.getMonth(),
      deadline.getDate(),
      );

      if (daysRemaining !== 7 && daysRemaining !== 3) continue;

      const alreadySent =
        daysRemaining === 7
          ? product.returnReminder7SentAt
          : product.returnReminder3SentAt;

      if (alreadySent) continue;

      const recipient = this.config.get<string>('MAIL_TO');
      const sender = this.config.get<string>('MAIL_FROM');

      if (!recipient || !sender) {
        this.logger.error('Faltan MAIL_TO o MAIL_FROM en la configuración.');
        return;
      }

      await this.transporter.sendMail({
        from: sender,
        to: recipient,
        subject: `Devolución próxima: ${product.name}`,
        text: [
          `Producto: ${product.name}`,
          `SKU: ${product.sku}`,
          `Plazo restante: ${daysRemaining} días`,
          `Fecha límite: ${deadlineDay.toLocaleDateString('es-ES', {
            timeZone: 'Europe/Madrid',
          })}`,
        ].join('\n'),
      });

      await this.prisma.product.update({
        where: { id: product.id },
        data:
          daysRemaining === 7
            ? { returnReminder7SentAt: new Date() }
            : { returnReminder3SentAt: new Date() },
      });

      this.logger.log(
        `Aviso de ${daysRemaining} días enviado para ${product.sku}`,
      );
    }
  }
  
  async sendTestEmail() {
    const recipient = this.config.get<string>('MAIL_TO');
    const sender = this.config.get<string>('MAIL_FROM');

    if (!recipient || !sender) {
      throw new Error('Faltan MAIL_TO o MAIL_FROM en la configuración.');
    }

    await this.transporter.sendMail({
      from: sender,
      to: recipient,
      subject: 'Prueba del sistema de devoluciones del ERP',
      text: [
        'El sistema de correo del ERP funciona correctamente.',
        '',
        'Esta es una prueba del servicio de recordatorios de devoluciones.',
        'No se ha modificado ningún producto.',
        '',
        'Los recordatorios automáticos están previstos para 7 y 3 días antes de la fecha límite.',
      ].join('\n'),
    });

    this.logger.log(`Correo de prueba enviado a ${recipient}`);
  }
  
  private getDaysRemaining(deadline: Date, today: Date): number {
    const deadlineDay = new Date(
      deadline.getFullYear(),
      deadline.getMonth(),
      deadline.getDate(),
    );

    const todayDay = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );

    return Math.round(
      (deadlineDay.getTime() - todayDay.getTime()) /
        (24 * 60 * 60 * 1000),
    );
  }


}
