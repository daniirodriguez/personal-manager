jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';

describe('MailService (Resend)', () => {
  const settings: Record<string, string | undefined> = {};
  const config = {
    get: (key: string) => settings[key],
  } as unknown as ConfigService;
  let fetchMock: jest.Mock;
  let service: MailService;

  beforeEach(() => {
    Object.assign(settings, {
      RESEND_API_KEY: ' re_clave_falsa ',
      MAIL_FROM: 'ERP <avisos@example.test>',
      MAIL_TO: 'yo@example.test',
    });
    fetchMock = jest
      .fn()
      .mockResolvedValue({ ok: true, text: () => Promise.resolve('') });
    global.fetch = fetchMock;
    service = new MailService(config);
  });

  it('envía por la API de Resend con la clave en la cabecera', async () => {
    await service.send({ subject: 'Asunto', text: 'Cuerpo' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer re_clave_falsa',
    );
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'ERP <avisos@example.test>',
      to: ['yo@example.test'],
      subject: 'Asunto',
      text: 'Cuerpo',
    });
  });

  it('dice qué falta y no llama a Resend si la configuración está incompleta', async () => {
    settings.RESEND_API_KEY = undefined;
    settings.MAIL_TO = '  ';

    expect(service.missingSettings()).toEqual(['RESEND_API_KEY', 'MAIL_TO']);
    await expect(service.send({ subject: 'x', text: 'y' })).rejects.toThrow(
      'Falta configurar el correo: RESEND_API_KEY, MAIL_TO.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('convierte una respuesta de error en un fallo con el motivo', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      text: () => Promise.resolve('{"message":"The domain is not verified"}'),
    });

    await expect(service.send({ subject: 'x', text: 'y' })).rejects.toThrow(
      'Resend respondió 403: {"message":"The domain is not verified"}',
    );
  });
});
