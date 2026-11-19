import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import type { Product } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { madridCalendarDate } from './reservation-reminders.service';
import * as nodemailer from 'nodemailer';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Estados en los que el artículo sigue en tu poder y todavía puede devolverse. */
const RETURNABLE_STATUSES = ['DISPONIBLE', 'RESERVA'] as const;

type ReminderField = 'returnReminder7SentAt' | 'returnReminder3SentAt';

@Injectable()
export class ReturnRemindersService {
  private readonly logger = new Logger(ReturnRemindersService.name);
  private readonly transporter: nodemailer.Transporter;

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

  /**
   * Avisa cuando faltan 7 días o menos, y de nuevo con 3 días o menos.
   *
   * Se usa «o menos» en lugar de «exactamente», para que un día en que el
   * servidor no ejecute la tarea (reinicio, servidor dormido) no haga perder
   * el aviso: se envía en la siguiente ejecución.
   */
  @Cron('0 0 9 * * *', { timeZone: 'Europe/Madrid' })
  async checkReturnDeadlines() {
    this.logger.log('Revisando plazos de devolución...');

    const today = madridCalendarDate(new Date());

    const products = await this.prisma.product.findMany({
      where: {
        returnEligible: true,
        returnDeadline: { not: null },
        status: { in: [...RETURNABLE_STATUSES] },
      },
    });

    const recipient = this.config.get<string>('MAIL_TO');
    const sender = this.config.get<string>('MAIL_FROM');
    if (!recipient || !sender) {
      if (products.length) {
        this.logger.error('Faltan MAIL_TO o MAIL_FROM en la configuración.');
      }
      return;
    }

    for (const product of products) {
      if (!product.returnDeadline) continue;

      const deadlineDay = madridCalendarDate(product.returnDeadline);
      const daysRemaining = Math.round(
        (deadlineDay.getTime() - today.getTime()) / DAY_MS,
      );
      if (daysRemaining < 0) continue; // plazo vencido

      const field = this.reminderToSend(product, daysRemaining);
      if (!field) continue;

      // Un fallo con un producto no impide avisar del resto.
      try {
        await this.sendReminder(product, field, daysRemaining, deadlineDay, {
          sender,
          recipient,
        });
      } catch (error) {
        this.logger.error(
          `No se pudo enviar el aviso de devolución de ${product.sku}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  private reminderToSend(
    product: Product,
    daysRemaining: number,
  ): ReminderField | null {
    if (daysRemaining <= 3 && !product.returnReminder3SentAt) {
      return 'returnReminder3SentAt';
    }
    if (daysRemaining <= 7 && !product.returnReminder7SentAt) {
      return 'returnReminder7SentAt';
    }
    return null;
  }

  private async sendReminder(
    product: Product,
    field: ReminderField,
    daysRemaining: number,
    deadlineDay: Date,
    mail: { sender: string; recipient: string },
  ) {
    const sentAt = new Date();
    // Si toca el aviso de 3 días sin haberse enviado el de 7, se marcan los
    // dos: no tiene sentido mandar después un aviso de «7 días».
    const data =
      field === 'returnReminder3SentAt'
        ? {
            returnReminder3SentAt: sentAt,
            returnReminder7SentAt: product.returnReminder7SentAt ?? sentAt,
          }
        : { returnReminder7SentAt: sentAt };

    // Reserva el aviso antes de enviarlo, para que dos servidores en marcha a
    // la vez (por ejemplo, el de Render y uno local) no lo manden dos veces.
    const claim = await this.prisma.product.updateMany({
      where: { id: product.id, [field]: null },
      data,
    });
    if (claim.count !== 1) return;

    try {
      await this.transporter.sendMail({
        from: mail.sender,
        to: mail.recipient,
        subject: `Devolución próxima: ${product.name}`,
        text: [
          `Producto: ${product.name}`,
          `SKU: ${product.sku}`,
          `Plazo restante: ${daysRemaining} ${daysRemaining === 1 ? 'día' : 'días'}`,
          `Fecha límite: ${deadlineDay.toLocaleDateString('es-ES', {
            timeZone: 'UTC',
          })}`,
        ].join('\n'),
      });
    } catch (error) {
      // Se libera la reserva para reintentarlo en la próxima ejecución.
      await this.prisma.product.updateMany({
        where: { id: product.id },
        data: {
          returnReminder7SentAt: product.returnReminder7SentAt,
          returnReminder3SentAt: product.returnReminder3SentAt,
        },
      });
      throw error;
    }

    this.logger.log(
      `Aviso de devolución (${daysRemaining} días) enviado para ${product.sku}`,
    );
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
        'Los recordatorios automáticos se envían cuando faltan 7 días o menos, y de nuevo con 3 días o menos.',
      ].join('\n'),
    });

    this.logger.log(`Correo de prueba enviado a ${recipient}`);
  }
}
