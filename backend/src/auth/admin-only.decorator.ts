import { SetMetadata } from '@nestjs/common';

export const ADMIN_ONLY_KEY = 'adminOnly';

/**
 * Restringe un endpoint (o controlador) al administrador, también para leer.
 * Sin esta marca, el invitado puede hacer GET. Se usa en lo que contiene
 * datos personales (facturas, datos del emisor).
 */
export const AdminOnly = () => SetMetadata(ADMIN_ONLY_KEY, true);
