import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const PREFIX = 'v1';

/**
 * Cifrado de los secretos de Cuentas (contraseñas, tarjetas, PIN, PUK) con
 * AES-256-GCM. La clave (VAULT_KEY, 32 bytes en base64) solo está en el
 * servidor: una copia de la base de datos no permite leerlos.
 *
 * Formato guardado: v1:<iv>:<etiqueta>:<texto cifrado>, todo en base64.
 */
@Injectable()
export class VaultService {
  constructor(private readonly config: ConfigService) {}

  private key(): Buffer {
    const raw = this.config.get<string>('VAULT_KEY')?.trim();
    const key = raw ? Buffer.from(raw, 'base64') : Buffer.alloc(0);
    if (key.length !== 32) {
      throw new ServiceUnavailableException(
        'Falta VAULT_KEY en la configuración (32 bytes en base64).',
      );
    }
    return key;
  }

  /** Cifra un valor. null o vacío se guarda como null. */
  encrypt(value: string | null | undefined): string | null {
    if (value == null || value === '') return null;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [PREFIX, iv, tag, data]
      .map((p) => (typeof p === 'string' ? p : p.toString('base64')))
      .join(':');
  }

  decrypt(stored: string | null | undefined): string | null {
    if (!stored) return null;
    const [prefix, iv, tag, data] = stored.split(':');
    if (prefix !== PREFIX || !iv || !tag || data === undefined) {
      throw new Error('Secreto con formato desconocido.');
    }
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key(),
      Buffer.from(iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }
}
