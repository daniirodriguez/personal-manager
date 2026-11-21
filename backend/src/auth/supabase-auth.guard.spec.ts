// @nestjs/config se publica solo como módulo ES y Jest no lo carga;
// aquí no se usa, así que se sustituye por un doble vacío.
jest.mock('@nestjs/config', () => ({
  ConfigService: class ConfigService {},
}));

import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SupabaseAuthGuard } from './supabase-auth.guard';
import { TokenClaims, TokenVerifierService } from './token-verifier.service';

type FakeRequest = {
  method: string;
  headers: Record<string, string | undefined>;
  user?: unknown;
};

function contextFor(request: FakeRequest): ExecutionContext {
  return {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function setup(options: {
  isPublic?: boolean;
  adminOnly?: boolean;
  claims?: TokenClaims | null;
  mfaRoles?: string;
}) {
  const reflector = {
    getAllAndOverride: jest.fn((key: string) =>
      key === 'adminOnly'
        ? (options.adminOnly ?? false)
        : (options.isPublic ?? false),
    ),
  } as unknown as Reflector;
  const verify = jest.fn().mockResolvedValue(options.claims ?? null);
  const config = { get: () => options.mfaRoles };
  const guard = new SupabaseAuthGuard(
    reflector,
    { verify } as unknown as TokenVerifierService,
    config as never,
  );
  return { guard, verify };
}

const withRole = (role: unknown, aal = 'aal2'): TokenClaims => ({
  sub: 'user-1',
  aal,
  app_metadata: { role },
});

describe('SupabaseAuthGuard', () => {
  describe('rutas solo para administrador', () => {
    const headers = { authorization: 'Bearer token' };

    it('el invitado no puede ni leer', async () => {
      const { guard } = setup({ adminOnly: true, claims: withRole('guest') });
      await expect(
        guard.canActivate(contextFor({ method: 'GET', headers })),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('el administrador sí', async () => {
      const { guard } = setup({ adminOnly: true, claims: withRole('admin') });
      await expect(
        guard.canActivate(contextFor({ method: 'GET', headers })),
      ).resolves.toBe(true);
    });
  });

  it('deja pasar las rutas marcadas como públicas sin mirar el token', async () => {
    const { guard, verify } = setup({ isPublic: true });
    const allowed = await guard.canActivate(
      contextFor({ method: 'GET', headers: {} }),
    );
    expect(allowed).toBe(true);
    expect(verify).not.toHaveBeenCalled();
  });

  it('rechaza con 401 si no hay cabecera Authorization', async () => {
    const { guard, verify } = setup({ claims: withRole('admin') });
    await expect(
      guard.canActivate(contextFor({ method: 'GET', headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(verify).not.toHaveBeenCalled();
  });

  it.each(['Basic abc', 'Bearer', 'Bearer   ', 'token-suelto', 'Bearer a b'])(
    'rechaza con 401 la cabecera mal formada "%s"',
    async (authorization) => {
      const { guard, verify } = setup({ claims: withRole('admin') });
      await expect(
        guard.canActivate(
          contextFor({ method: 'GET', headers: { authorization } }),
        ),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(verify).not.toHaveBeenCalled();
    },
  );

  it('rechaza con 401 un token que no supera la verificación', async () => {
    const { guard, verify } = setup({ claims: null });
    await expect(
      guard.canActivate(
        contextFor({
          method: 'GET',
          headers: { authorization: 'Bearer malo' },
        }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(verify).toHaveBeenCalledWith('malo');
  });

  it.each([
    undefined,
    null,
    '',
    'ADMIN',
    'authenticated',
    'superuser',
    1,
    ['admin'],
  ])('rechaza con 403 un token válido con rol %p', async (role) => {
    const { guard } = setup({ claims: withRole(role) });
    await expect(
      guard.canActivate(
        contextFor({ method: 'GET', headers: { authorization: 'Bearer t' } }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rechaza con 403 un token válido sin app_metadata', async () => {
    const { guard } = setup({ claims: { sub: 'user-1' } });
    await expect(
      guard.canActivate(
        contextFor({ method: 'GET', headers: { authorization: 'Bearer t' } }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('permite leer al invitado', async () => {
    const { guard } = setup({ claims: withRole('guest') });
    const request: FakeRequest = {
      method: 'GET',
      headers: { authorization: 'Bearer t' },
    };
    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.user).toEqual({ id: 'user-1', role: 'guest' });
  });

  it.each(['POST', 'PATCH', 'PUT', 'DELETE'])(
    'impide al invitado usar %s',
    async (method) => {
      const { guard } = setup({ claims: withRole('guest') });
      await expect(
        guard.canActivate(
          contextFor({ method, headers: { authorization: 'Bearer t' } }),
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it.each(['GET', 'POST', 'PATCH', 'DELETE'])(
    'permite al administrador usar %s',
    async (method) => {
      const { guard } = setup({ claims: withRole('admin') });
      const request: FakeRequest = {
        method,
        headers: { authorization: 'bearer t' },
      };
      await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
      expect(request.user).toEqual({ id: 'user-1', role: 'admin' });
    },
  );

  describe('verificación en dos pasos', () => {
    const req = (method = 'GET') =>
      contextFor({ method, headers: { authorization: 'Bearer t' } });

    it('por defecto exige aal2 al administrador', async () => {
      const { guard } = setup({ claims: withRole('admin', 'aal1') });
      await expect(guard.canActivate(req())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('rechaza al administrador si el token no indica el nivel', async () => {
      const { guard } = setup({
        claims: { sub: 'user-1', app_metadata: { role: 'admin' } },
      });
      await expect(guard.canActivate(req())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('deja pasar al administrador con aal2', async () => {
      const { guard } = setup({ claims: withRole('admin', 'aal2') });
      await expect(guard.canActivate(req('DELETE'))).resolves.toBe(true);
    });

    it('por defecto no lo exige al invitado', async () => {
      const { guard } = setup({ claims: withRole('guest', 'aal1') });
      await expect(guard.canActivate(req())).resolves.toBe(true);
    });

    it('MFA_REQUIRED_ROLES=none lo desactiva', async () => {
      const { guard } = setup({
        claims: withRole('admin', 'aal1'),
        mfaRoles: 'none',
      });
      await expect(guard.canActivate(req())).resolves.toBe(true);
    });

    it('MFA_REQUIRED_ROLES=admin,guest lo exige a ambos', async () => {
      const { guard } = setup({
        claims: withRole('guest', 'aal1'),
        mfaRoles: 'admin, guest',
      });
      await expect(guard.canActivate(req())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });
});
