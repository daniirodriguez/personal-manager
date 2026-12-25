import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';

const DAY_MS = 24 * 60 * 60 * 1000;

// Compare calendar dates in Madrid, independently of the server timezone and DST.
export function madridCalendarDate(now: Date): Date {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = (name: string) =>
    Number(parts.find((p) => p.type === name)?.value);
  return new Date(Date.UTC(value('year'), value('month') - 1, value('day')));
}

/**
 * Días de antelación del aviso de una reserva. La columna de la base de datos
 * se sigue llamando «reservationReminder20SentAt» por historia: marca que el
 * aviso ya se envió, sea con la antelación que sea.
 */
export const RESERVATION_REMINDER_DAYS = 50;

@Injectable()
export class ReservationRemindersService {
  private readonly logger = new Logger(ReservationRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  /** Lo lanza la revisión diaria (POST /jobs/daily). Devuelve los avisos enviados. */
  async checkReservationReleases(): Promise<number> {
    const today = madridCalendarDate(new Date());
    const products = await this.prisma.product.findMany({
      where: {
        status: 'RESERVA',
        reservationReleaseDate: {
          gte: today,
          lte: new Date(today.getTime() + RESERVATION_REMINDER_DAYS * DAY_MS),
        },
        reservationReminder20SentAt: null,
      },
    });
    let sent = 0;

    for (const product of products) {
      if (!product.reservationReleaseDate) continue;
      const releaseDate = product.reservationReleaseDate;
      const daysRemaining = Math.round(
        (releaseDate.getTime() - today.getTime()) / DAY_MS,
      );
      const claimedAt = new Date();
      try {
        // Claim atomically so concurrent executions do not send the same reminder.
        const claim = await this.prisma.product.updateMany({
          where: {
            id: product.id,
            status: 'RESERVA',
            reservationReleaseDate: releaseDate,
            reservationReminder20SentAt: null,
          },
          data: { reservationReminder20SentAt: claimedAt },
        });
        if (claim.count !== 1) continue;
        try {
          await this.mail.send({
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
        sent++;
        this.logger.log(`Aviso de reserva enviado para ${product.id}`);
      } catch (error) {
        this.logger.error(
          `No se pudo enviar el aviso de reserva para ${product.id}; se reintentará en la siguiente revisión: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return sent;
  }
}
