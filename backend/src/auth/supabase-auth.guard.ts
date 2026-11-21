import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ADMIN_ONLY_KEY } from './admin-only.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';
import { TokenVerifierService } from './token-verifier.service';

export type AppRole = 'admin' | 'guest';
export type AuthenticatedUser = { id: string; role: AppRole };

/** Roles que pueden entrar. Un token válido sin uno de estos roles no pasa. */
const ROLES_WITH_ACCESS: readonly AppRole[] = ['admin', 'guest'];

/**
 * Roles que deben haber pasado la verificación en dos pasos (token 'aal2').
 * Variable MFA_REQUIRED_ROLES, separados por comas; por defecto, 'admin'.
 * Si alguna vez pierdes el acceso a la app de autenticación, se puede
 * desactivar temporalmente con MFA_REQUIRED_ROLES=none.
 */
function parseMfaRoles(value: string | undefined): string[] {
  if (value === undefined || value.trim() === '') return ['admin'];
  if (value.trim().toLowerCase() === 'none') return [];
  return value
    .split(',')
    .map((role) => role.trim())
    .filter(Boolean);
}

/** Métodos que no modifican datos: los únicos permitidos al rol `guest`. */
const READ_ONLY_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Guard global: exige un token de sesión de Supabase en todas las rutas,
 * salvo las marcadas con @Public().
 *
 * - Sin token o con token inválido/caducado → 401.
 * - Token válido pero sin rol `admin` o `guest` en app_metadata → 403.
 *   (app_metadata solo se puede cambiar desde el panel o con la clave
 *   secreta; el usuario no puede asignarse un rol a sí mismo.)
 * - Rol que exige verificación en dos pasos sin haberla hecho → 403.
 * - Rol `guest` intentando modificar datos → 403.
 */
@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private readonly mfaRoles: string[];

  constructor(
    private readonly reflector: Reflector,
    private readonly tokenVerifier: TokenVerifierService,
    config: ConfigService,
  ) {
    this.mfaRoles = parseMfaRoles(config.get<string>('MFA_REQUIRED_ROLES'));
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();

    const token = extractBearerToken(request.headers.authorization);
    if (!token) throw new UnauthorizedException('Falta el token de sesión.');

    const claims = await this.tokenVerifier.verify(token);
    if (!claims) {
      throw new UnauthorizedException('Sesión no válida o caducada.');
    }

    const role = claims.app_metadata?.role;
    if (!isAppRole(role)) {
      throw new ForbiddenException('Tu cuenta no tiene acceso.');
    }

    if (this.mfaRoles.includes(role) && claims.aal !== 'aal2') {
      throw new ForbiddenException('Falta la verificación en dos pasos.');
    }

    const adminOnly = this.reflector.getAllAndOverride<boolean>(
      ADMIN_ONLY_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (adminOnly && role !== 'admin') {
      throw new ForbiddenException('Tu cuenta no tiene acceso a esta sección.');
    }

    if (!READ_ONLY_METHODS.includes(request.method) && role !== 'admin') {
      throw new ForbiddenException('Tu cuenta es de solo lectura.');
    }

    request.user = { id: claims.sub, role };
    return true;
  }
}

function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

function isAppRole(value: unknown): value is AppRole {
  return (
    typeof value === 'string' &&
    (ROLES_WITH_ACCESS as readonly string[]).includes(value)
  );
}
