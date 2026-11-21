import { ValidationPipe } from '@nestjs/common';

/**
 * Validación de todas las peticiones. Solo se aceptan los campos declarados
 * en los DTO: un campo desconocido, o uno que gestiona el servidor (id,
 * createdAt, returnDeadline, fechas de envío de avisos…), se rechaza con 400
 * en lugar de llegar a la base de datos.
 */
export function createValidationPipe() {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}
