import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Marca un endpoint como accesible sin token.
 * Todo lo que no lleve este decorador exige sesión y rol (ver SupabaseAuthGuard).
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
