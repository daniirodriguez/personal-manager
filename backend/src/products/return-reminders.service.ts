import { Injectable, Logger } from '@nestjs/common';
import type { Product } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { madridCalendarDate } from './reservation-reminders.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Estados en los que el artículo sigue en tu poder y todavía puede devolverse. */
const RETURNABLE_STATUSES = ['DISPONIBLE', 'RESERVA'] as const;

type ReminderField = 'returnReminder7SentAt' | 'returnReminder3SentAt';

@Injectable()
export class ReturnRemindersService {
  private readonly logger = new Logger(ReturnRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  /**
   * Avisa cuando faltan 7 días o menos, y de nuevo con 3 días o menos.
   *
   * Se usa «o menos» en lugar de «exactamente», para que un día en que el
   * servidor no ejecute la tarea (reinicio, servidor dormido) no haga perder
   * el aviso: se envía en la siguiente ejecución.
   *
   * Lo lanza la revisión diaria (POST /jobs/daily). Devuelve los avisos enviados.
   */
  async checkReturnDeadlines(): Promise<number> {
    this.logger.log('Revisando plazos de devolución...');

    const today = madridCalendarDate(new Date());

    const products = await this.prisma.product.findMany({
      where: {
        returnEligible: true,
        returnDeadline: { not: null },
        status: { in: [...RETURNABLE_STATUSES] },
      },
    });

    let sent = 0;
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
        if (
          await this.sendReminder(product, field, daysRemaining, deadlineDay)
        ) {
          sent++;
        }
      } catch (error) {
        this.logger.error(
          `No se pudo enviar el aviso de devolución de ${product.sku}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    return sent;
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
  ): Promise<boolean> {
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
    if (claim.count !== 1) return false;

    try {
      await this.mail.send({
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
    return true;
  }
}
