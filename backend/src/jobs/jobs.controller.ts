import {
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'crypto';
import { Public } from '../auth/public.decorator';
import { MailService } from '../mail/mail.service';
import { ReservationRemindersService } from '../products/reservation-reminders.service';
import { ReturnRemindersService } from '../products/return-reminders.service';
import { InvestmentsService } from '../investments/investments.service';
import { WealthService } from '../wealth/wealth.service';

/**
 * Tareas que lanza un programador externo (GitHub Actions) con una clave.
 *
 * En el plan gratuito de Render el servidor se duerme, así que un programador
 * interno no se ejecuta a su hora. La llamada externa lo despierta y lanza la
 * revisión. Repetirla no duplica avisos: cada aviso se reserva antes de enviarse.
 */
@Public()
@Controller('jobs')
export class JobsController {
  private readonly logger = new Logger(JobsController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly reservations: ReservationRemindersService,
    private readonly returns: ReturnRemindersService,
    private readonly investments: InvestmentsService,
    private readonly wealth: WealthService,
  ) {}

  private checkSecret(provided: string | undefined) {
    const expected = this.config.get<string>('JOBS_SECRET')?.trim();
    if (!expected) {
      throw new ServiceUnavailableException('JOBS_SECRET no está configurada.');
    }
    // Se comparan los resúmenes para que la comparación no dependa de la longitud.
    const digest = (value: string) =>
      createHash('sha256').update(value).digest();
    if (
      !provided ||
      !timingSafeEqual(digest(provided.trim()), digest(expected))
    ) {
      throw new UnauthorizedException('Clave de tareas no válida.');
    }
  }

  @Post('daily')
  @HttpCode(200)
  async daily(@Headers('x-jobs-secret') secret?: string) {
    this.checkSecret(secret);
    const missing = this.mail.missingSettings();
    if (missing.length) {
      throw new ServiceUnavailableException(
        `Falta configurar el correo: ${missing.join(', ')}.`,
      );
    }

    const reservations = await this.reservations.checkReservationReleases();
    const returns = await this.returns.checkReturnDeadlines();
    // Precios y foto diaria del patrimonio: si fallan, los avisos ya se han enviado.
    const prices = await this.investments.refreshAll().catch((e: unknown) => ({
      error: e instanceof Error ? e.message : 'error',
    }));
    const snapshot = await this.wealth.takeSnapshot().catch((e: unknown) => ({
      error: e instanceof Error ? e.message : 'error',
    }));
    // Años anteriores (hoja PN) con el valor de las inversiones a 31/12.
    const years = await this.wealth
      .rebuildYears()
      .then((r) => r.length)
      .catch((e: unknown) => ({
        error: e instanceof Error ? e.message : 'error',
      }));
    const result = { reservations, returns, prices, snapshot, years };
    this.logger.log(`Revisión diaria: ${JSON.stringify(result)}`);
    return result;
  }

  @Post('test-email')
  @HttpCode(200)
  async testEmail(@Headers('x-jobs-secret') secret?: string) {
    this.checkSecret(secret);
    await this.mail.send({
      subject: 'Prueba de avisos del ERP',
      text: [
        'El correo del ERP funciona.',
        '',
        'Cada mañana se revisan las reservas próximas (aviso 20 días antes del lanzamiento)',
        'y los plazos de devolución (avisos con 7 y con 3 días o menos).',
        'Esta prueba no ha modificado ningún producto.',
      ].join('\n'),
    });
    return { sent: true };
  }
}
