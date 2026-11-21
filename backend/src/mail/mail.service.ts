import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 15_000;

export interface MailMessage {
  subject: string;
  text: string;
}

/**
 * Envía los avisos por la API HTTPS de Resend.
 *
 * Render, en el plan gratuito, bloquea los puertos de correo (25, 465 y 587),
 * así que no se puede usar SMTP. Remitente y destinatario salen de la
 * configuración: los avisos son siempre para el dueño del ERP.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  private settings() {
    const clean = (key: string) => this.config.get<string>(key)?.trim() || '';
    return {
      apiKey: clean('RESEND_API_KEY'),
      from: clean('MAIL_FROM'),
      to: clean('MAIL_TO'),
    };
  }

  /** Lo que falta para poder enviar; vacío si está todo. */
  missingSettings(): string[] {
    const { apiKey, from, to } = this.settings();
    return [
      !apiKey && 'RESEND_API_KEY',
      !from && 'MAIL_FROM',
      !to && 'MAIL_TO',
    ].filter((v): v is string => Boolean(v));
  }

  async send(message: MailMessage): Promise<void> {
    const missing = this.missingSettings();
    if (missing.length) {
      throw new Error(`Falta configurar el correo: ${missing.join(', ')}.`);
    }
    const { apiKey, from, to } = this.settings();

    const response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: to.split(',').map((address) => address.trim()),
        subject: message.subject,
        text: message.text,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      // El cuerpo de Resend explica el motivo (remitente no verificado, clave
      // no válida…) y nunca incluye la clave.
      const detail = (await response.text().catch(() => '')).slice(0, 300);
      throw new Error(`Resend respondió ${response.status}: ${detail}`);
    }

    this.logger.log(`Correo enviado: «${message.subject}»`);
  }
}
