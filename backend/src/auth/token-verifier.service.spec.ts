// @nestjs/config se publica solo como módulo ES y Jest no lo carga.
jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));
jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }));

import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { TokenVerifierService } from './token-verifier.service';

const getClaims = jest.fn();

function createService(env: Record<string, string>) {
  const config = {
    getOrThrow: (key: string) => {
      if (!(key in env)) throw new Error(`Falta ${key}`);
      return env[key];
    },
  } as unknown as ConfigService;
  return new TokenVerifierService(config);
}

const ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
};

const inSeconds = (ms: number) => Math.floor((Date.now() + ms) / 1000);

describe('TokenVerifierService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    getClaims.mockReset();
    (createClient as jest.Mock).mockReset();
    (createClient as jest.Mock).mockReturnValue({ auth: { getClaims } });
  });

  afterEach(() => jest.useRealTimers());

  it('no arranca si falta la configuración de Supabase', () => {
    expect(() => createService({})).toThrow('Falta SUPABASE_URL');
    expect(() => createService({ SUPABASE_URL: ENV.SUPABASE_URL })).toThrow(
      'Falta SUPABASE_PUBLISHABLE_KEY',
    );
  });

  it('devuelve null cuando Supabase rechaza el token', async () => {
    getClaims.mockResolvedValue({ data: null, error: new Error('invalid') });
    await expect(createService(ENV).verify('malo')).resolves.toBeNull();
  });

  it('devuelve null si el token no identifica a un usuario', async () => {
    getClaims.mockResolvedValue({ data: { claims: {} }, error: null });
    await expect(createService(ENV).verify('raro')).resolves.toBeNull();
  });

  it('devuelve los datos del token válido y no repite la consulta durante un minuto', async () => {
    const claims = {
      sub: 'user-1',
      exp: inSeconds(3_600_000),
      app_metadata: { role: 'admin' },
    };
    getClaims.mockResolvedValue({ data: { claims }, error: null });
    const service = createService(ENV);

    await expect(service.verify('bueno')).resolves.toEqual(claims);
    await expect(service.verify('bueno')).resolves.toEqual(claims);
    expect(getClaims).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(61_000);
    await service.verify('bueno');
    expect(getClaims).toHaveBeenCalledTimes(2);
  });

  it('no sirve desde la memoria un token que ya ha caducado', async () => {
    const claims = { sub: 'user-1', exp: inSeconds(10_000) };
    getClaims.mockResolvedValueOnce({ data: { claims }, error: null });
    getClaims.mockResolvedValueOnce({
      data: null,
      error: new Error('expired'),
    });
    const service = createService(ENV);

    await expect(service.verify('corto')).resolves.toEqual(claims);
    jest.advanceTimersByTime(11_000);
    await expect(service.verify('corto')).resolves.toBeNull();
  });

  it('no guarda en memoria los tokens rechazados', async () => {
    getClaims.mockResolvedValue({ data: null, error: new Error('invalid') });
    const service = createService(ENV);
    await service.verify('malo');
    await service.verify('malo');
    expect(getClaims).toHaveBeenCalledTimes(2);
  });
});
