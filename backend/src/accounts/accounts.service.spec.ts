jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AccountsService } from './accounts.service';
import { VaultService } from './vault.service';

describe('AccountsService', () => {
  const vault = new VaultService({
    get: () => randomBytes(32).toString('base64'),
  } as unknown as ConfigService);
  const fixedKeyVault = (() => {
    const k = randomBytes(32).toString('base64');
    return new VaultService({ get: () => k } as unknown as ConfigService);
  })();
  void vault;

  const account = {
    id: 'a1',
    platform: 'Ticketmaster',
    email: 'x@example.test',
    passwordEnc: fixedKeyVault.encrypt('pw-1'),
  };
  const card = {
    id: 'c1',
    bank: 'bunq',
    numberEnc: fixedKeyVault.encrypt('4111111111111111'),
    cvvEnc: fixedKeyVault.encrypt('123'),
  };
  const line = {
    id: 'l1',
    device: 'iPhone',
    pinEnc: fixedKeyVault.encrypt('1234'),
    pukEnc: null,
  };
  const prisma = {
    accountSection: { findMany: jest.fn().mockResolvedValue([]) },
    accountHolder: { findMany: jest.fn().mockResolvedValue([]) },
    phoneLine: {
      findMany: jest.fn().mockResolvedValue([line]),
      findUnique: jest.fn().mockResolvedValue(line),
    },
    paymentCard: {
      findMany: jest.fn().mockResolvedValue([card]),
      findUnique: jest.fn().mockResolvedValue(card),
      create: jest.fn(({ data }) => Promise.resolve({ id: 'c2', ...data })),
    },
    account: {
      findMany: jest.fn().mockResolvedValue([account]),
      findUnique: jest.fn().mockResolvedValue(account),
    },
  };
  const service = new AccountsService(
    prisma as unknown as PrismaService,
    fixedKeyVault,
  );

  it('la lista no incluye secretos, solo si existen', async () => {
    const o = await service.overview();
    const json = JSON.stringify(o);
    expect(json).not.toMatch(/Enc"/);
    expect(json).not.toContain('pw-1');
    expect(o.accounts[0]).toMatchObject({ hasPassword: true });
    expect(o.cards[0]).toMatchObject({ hasNumber: true, hasCvv: true });
    expect(o.lines[0]).toMatchObject({ hasPin: true, hasPuk: false });
  });

  it('descifra un secreto bajo demanda', async () => {
    await expect(
      service.getSecret({ kind: 'account', id: 'a1', field: 'password' }),
    ).resolves.toEqual({ value: 'pw-1' });
    await expect(
      service.getSecret({ kind: 'card', id: 'c1', field: 'cvv' }),
    ).resolves.toEqual({ value: '123' });
    await expect(
      service.getSecret({ kind: 'line', id: 'l1', field: 'pin' }),
    ).resolves.toEqual({ value: '1234' });
  });

  it('no deja pedir un campo que no es secreto de ese elemento', async () => {
    await expect(
      service.getSecret({ kind: 'account', id: 'a1', field: 'cvv' }),
    ).rejects.toThrow(/no es un secreto/);
  });

  it('al crear una tarjeta guarda los 4 últimos dígitos y cifra el número', async () => {
    const created = await service.createCard({
      bank: 'Wise',
      number: '4165 0000 2222 1934',
      cvv: '702',
      expiry: '01/27',
    });
    const [{ data }] = prisma.paymentCard.create.mock.calls[0] as [
      { data: Record<string, string> },
    ];
    expect(data.last4).toBe('1934');
    expect(data.numberEnc).not.toContain('4165');
    expect(fixedKeyVault.decrypt(data.numberEnc)).toBe('4165000022221934');
    expect(created).not.toHaveProperty('numberEnc');
  });
});
