# Backend

API REST del ERP, hecha con NestJS y Prisma sobre PostgreSQL. Todas las rutas exigen un token de Supabase; las de datos personales (facturas, finanzas, inversiones, cuentas), además, el rol de administrador.

```bash
cp .env.example .env
npm install
npx prisma migrate deploy
npm run start:dev
```

- `prisma/schema.prisma`: modelo de datos. Las migraciones están en `prisma/migrations`.
- `src/<módulo>`: cada área tiene su controlador, servicio, DTOs y pruebas.
- `src/validation.ts`: validación global (rechaza campos desconocidos).
- `test/app.e2e-spec.ts`: pruebas de la API con los servicios simulados.

Consulta el [README principal](../README.md) para la visión general.
