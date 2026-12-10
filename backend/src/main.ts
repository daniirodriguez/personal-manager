import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { createValidationPipe } from './validation';

/**
 * Orígenes (dominios del frontend) que pueden llamar a la API desde un
 * navegador. Variable CORS_ORIGINS, separados por comas. Ejemplo:
 *   CORS_ORIGINS=https://mi-erp.vercel.app,http://localhost:3001
 */
function parseCorsOrigins(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // El logo se sube en base64 dentro del JSON: hasta ~700 KB por petición.
  app.useBodyParser('json', { limit: '1mb' });

  const corsOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);
  if (corsOrigins.length > 0) {
    app.enableCors({ origin: corsOrigins });
  } else {
    // Sin CORS_ORIGINS se mantiene el comportamiento anterior (cualquier
    // origen). El acceso a los datos lo protege igualmente el token.
    new Logger('Bootstrap').warn(
      'CORS_ORIGINS no está definida: la API acepta peticiones desde cualquier origen.',
    );
    app.enableCors();
  }

  app.useGlobalPipes(createValidationPipe());

  await app.listen(3000);
}
void bootstrap();
