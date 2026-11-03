import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import * as nodemailer from 'nodemailer';

const DAY_MS = 24 * 60 * 60 * 1000;

// Compare calendar dates in Madrid, independently of the server timezone and DST.
export function madridCalendarDate(now: Date): Date {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const value = (name: string) => Number(parts.find(p => p.type === name)?.value);
  return new Date(Date.UTC(value('year'), value('month') - 1, value('day')));
}

@Injectable()
export class ReservationRemindersService {
  private readonly logger = new Logger(ReservationRemindersService.name);
  private readonly transporter: nodemailer.Transporter;

  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {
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

  @Cron('0 0 9 * * *', { timeZone: 'Europe/Madrid' })
  async checkReservationReleases() {
    const today = madridCalendarDate(new Date());
    const products = await this.prisma.product.findMany({
      where: {
        status: 'RESERVA',
        reservationReleaseDate: { gte: today, lte: new Date(today.getTime() + 20 * DAY_MS) },
        reservationReminder20SentAt: null,
      },
    });
    if (!products.length) return;
    const recipient = this.config.get<string>('MAIL_TO');
    const sender = this.config.get<string>('MAIL_FROM');
    if (!recipient || !sender) {
      this.logger.error('Faltan MAIL_TO o MAIL_FROM para los avisos de reservas.');
      return;
    }

    for (const product of products) {
      if (!product.reservationReleaseDate) continue;
      const releaseDate = product.reservationReleaseDate;
      const daysRemaining = Math.round((releaseDate.getTime() - today.getTime()) / DAY_MS);
      const claimedAt = new Date();
      try {
        // Claim atomically so concurrent executions do not send the same reminder.
        const claim = await this.prisma.product.updateMany({
          where: { id: product.id, status: 'RESERVA', reservationReleaseDate: releaseDate, reservationReminder20SentAt: null },
          data: { reservationReminder20SentAt: claimedAt },
        });
        if (claim.count !== 1) continue;
        try {
          await this.transporter.sendMail({
            from: sender, to: recipient,
            subject: `Reserva próxima: ${product.name} — ${daysRemaining} días`,
            text: [
              `Producto: ${product.name}`,
              `SKU: ${product.sku}`,
              `Proveedor: ${product.supplier || 'Sin indicar'}`,
              `Fecha de lanzamiento: ${releaseDate.toLocaleDateString('es-ES', { timeZone: 'UTC' })}`,
              `Faltan ${daysRemaining} días para el lanzamiento.`,
              '',
              'Ya puedes preparar el anuncio de preventa en eBay o en la plataforma que prefieras.',
              'La fecha de lanzamiento es orientativa y no confirma la entrega en tu domicilio.',
            ].join('\n'),
          });
        } catch (error) {
          // A failed delivery can be retried on the next daily check.
          await this.prisma.product.updateMany({
            where: { id: product.id, reservationReminder20SentAt: claimedAt },
            data: { reservationReminder20SentAt: null },
          });
          throw error;
        }
        this.logger.log(`Aviso de reserva enviado para ${product.id}`);
      } catch {
        this.logger.error(`No se pudo enviar el aviso de reserva para ${product.id}; se reintentará en la siguiente revisión.`);
      }
    }
  }
}
