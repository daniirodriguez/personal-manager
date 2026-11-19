import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from './public.decorator';
import { TokenVerifierService } from './token-verifier.service';

export type AppRole = 'admin' | 'guest';
export type AuthenticatedUser = { id: string; role: AppRole };

/** Roles que pueden entrar. Un token válido sin uno de estos roles no pasa. */
const ROLES_WITH_ACCESS: readonly AppRole[] = ['admin', 'guest'];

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
 * - Rol `guest` intentando modificar datos → 403.
 */
@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokenVerifier: TokenVerifierService,
  ) {}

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
