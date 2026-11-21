jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { VaultService } from './vault.service';

describe('VaultService', () => {
  const key = randomBytes(32).toString('base64');
  const vault = (k?: string) =>
    new VaultService({ get: () => k } as unknown as ConfigService);

  it('cifra y descifra; cada cifrado es distinto', () => {
    const v = vault(key);
    const a = v.encrypt('Contraseña#1');
    const b = v.encrypt('Contraseña#1');
    expect(a).not.toContain('Contraseña');
    expect(a).not.toBe(b);
    expect(v.decrypt(a)).toBe('Contraseña#1');
  });

  it('vacío o null se guarda como null', () => {
    expect(vault(key).encrypt('')).toBeNull();
    expect(vault(key).encrypt(null)).toBeNull();
    expect(vault(key).decrypt(null)).toBeNull();
  });

  it('detecta un secreto manipulado', () => {
    const v = vault(key);
    const parts = v.encrypt('1234').split(':');
    parts[3] = Buffer.from('9999').toString('base64');
    expect(() => v.decrypt(parts.join(':'))).toThrow();
  });

  it('con otra clave no se puede leer', () => {
    const stored = vault(key).encrypt('secreto');
    expect(() =>
      vault(randomBytes(32).toString('base64')).decrypt(stored),
    ).toThrow();
  });

  it('sin VAULT_KEY válida no cifra nada', () => {
    expect(() => vault(undefined).encrypt('x')).toThrow(
      ServiceUnavailableException,
    );
    expect(() => vault('corta').encrypt('x')).toThrow(
      ServiceUnavailableException,
    );
  });
});
