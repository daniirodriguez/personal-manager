import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
/*
  // 1. Habilitamos CORS seguro para que Vercel no sea bloqueado
  app.enableCors({
    origin: true, 
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });

  // 2. Le decimos al servidor que use el puerto dinámico de Render
  await app.listen(process.env.PORT || 3000);*/
  app.useGlobalPipes(new ValidationPipe());

  await app.listen(3000);
}
bootstrap();