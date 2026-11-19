import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SupabaseAuthGuard } from './supabase-auth.guard';
import { TokenVerifierService } from './token-verifier.service';

@Module({
  providers: [
    TokenVerifierService,
    // Guard global: se aplica a todos los controladores de la aplicación.
    { provide: APP_GUARD, useClass: SupabaseAuthGuard },
  ],
})
export class AuthModule {}
