# Personal Manager

Gestor personal y de negocio para un autónomo en España que revende zapatillas, ropa, coleccionables y entradas. En una sola aplicación junta el negocio (inventario, ventas por plataforma, facturación con series y regímenes de IVA, avisos de devoluciones y reservas) con las finanzas personales, las inversiones y el patrimonio.

Lo uso a diario para llevar mi negocio de reventa. El logo no está en el código: cada uno sube el suyo desde la propia aplicación (menú del perfil › Logo) y se usa en la barra superior, en el icono de la pestaña y del móvil y en los PDF de las facturas.

## Qué hace

- **Inventario y ventas.** Ficha de cada artículo con compra, gastos, envío y venta; estados (disponible, reservado, en envío, vendido, devolución); alta de varias unidades a la vez; venta rápida desde la lista.
- **Fiscalidad.** Regímenes REBU, general (21 % y 10 %), exportación, entrega intracomunitaria y operación no sujeta; fecha de devengo de cada venta; cálculo del IVA y del beneficio; facturas de compra y justificantes; exportación trimestral a Excel para la gestoría; seguimiento DAC7 por plataforma.
- **Facturas de venta.** Series FS (simplificada) y FG (completa) con numeración correlativa por fecha de la operación y PDF con el logo que subas. Emisión individual o por lotes del trimestre (mezclando FS y FG, con los datos del comprador de cada FG), registro de facturas hechas a mano con su PDF, y sustitución del PDF de una factura.
- **Avisos por correo.** Fin del plazo de devolución y lanzamientos de reservas, con una tarea diaria en GitHub Actions.
- **Cuentas.** Titulares, líneas, tarjetas y cuentas de plataformas, con los secretos cifrados (AES-256-GCM).
- **Finanzas personales.** Presupuesto mensual por bloques, cuentas, deudas e importación desde Excel; seguimiento de «dinero en cuentas» desde un punto de partida.
- **Inversiones.** Fondos, ETFs y cripto con precios automáticos (Yahoo Finance y Kraken), conversión de divisas y ganancia real ajustada a la inflación (IPCA de Eurostat).
- **Inicio.** Patrimonio neto, evolución y reparto.

## Tecnologías

| Parte | Tecnologías |
|---|---|
| `frontend/` | Next.js 16, React 19, Tailwind CSS 4, GSAP, pdf-lib, ExcelJS |
| `backend/` | NestJS 11, Prisma 5, PostgreSQL, class-validator |
| Servicios | Supabase (autenticación con verificación en dos pasos, base de datos y almacén), Resend (correo), Vercel (frontend), Render (backend), GitHub Actions (tareas diarias) |

## Estructura

```
backend/           API REST (NestJS + Prisma)
  prisma/          esquema y migraciones
  src/             un módulo por área: products, invoices, finance, investments, wealth, accounts…
  test/            pruebas de extremo a extremo
frontend/          aplicación web (Next.js)
  app/             páginas
  components/      componentes de interfaz
  lib/             lógica compartida: API, fiscalidad, PDF, importación de Excel…
.github/workflows/ tarea diaria de avisos
```

## Instalación

Clonar el repositorio te da solo el código: cada persona usa su propio proyecto de Supabase, su base de datos y sus usuarios. Nadie tiene acceso a los datos de otra instalación.

Necesitas:

- Node.js 20 o superior y Git.
- Una cuenta gratuita de [Supabase](https://supabase.com) (inicio de sesión, base de datos en remoto y almacén de facturas).
- Docker, solo si quieres la base de datos en tu ordenador.
- Opcional: [Resend](https://resend.com) para los avisos por correo.

### 1. Prepara Supabase (una vez)

1. Crea un proyecto en Supabase.
2. **Claves:** en *Project Settings › API Keys* copia la URL del proyecto (`https://xxxx.supabase.co`) y la clave **publishable** (`sb_publishable_…`). Nunca uses la clave `secret` en este proyecto.
3. **Cierra el registro:** en *Authentication › Sign In / Providers* desactiva *Allow new users to sign up*. La app no tiene registro público: los usuarios se crean a mano.
4. **Crea tu usuario:** en *Authentication › Users › Add user*, con tu correo y una contraseña.
5. **Dale un rol.** La API solo deja entrar a usuarios con rol `admin` (todo) o `guest` (solo lectura del negocio). En *SQL Editor* ejecuta, con tu correo:

   ```sql
   update auth.users
   set raw_app_meta_data = raw_app_meta_data || '{"role": "admin"}'
   where email = 'tu-correo@ejemplo.com';
   ```

   El rol va dentro del token de sesión: si ya habías entrado, cierra sesión y vuelve a entrar para que se aplique.

6. **Almacén de facturas:** en *SQL Editor* crea el almacén privado `invoices` y sus permisos:

   ```sql
   insert into storage.buckets (id, name, public)
   values ('invoices', 'invoices', false)
   on conflict (id) do nothing;

   -- Ver: cualquier usuario con rol
   create policy "invoices_leer" on storage.objects for select to authenticated
   using (bucket_id = 'invoices'
     and (auth.jwt() -> 'app_metadata' ->> 'role') in ('admin', 'guest'));

   -- Subir, cambiar y borrar: solo el administrador con la verificación en dos pasos hecha
   create policy "invoices_subir" on storage.objects for insert to authenticated
   with check (bucket_id = 'invoices'
     and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
     and (auth.jwt() ->> 'aal') = 'aal2');
   create policy "invoices_cambiar" on storage.objects for update to authenticated
   using (bucket_id = 'invoices'
     and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
     and (auth.jwt() ->> 'aal') = 'aal2');
   create policy "invoices_borrar" on storage.objects for delete to authenticated
   using (bucket_id = 'invoices'
     and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
     and (auth.jwt() ->> 'aal') = 'aal2');
   ```

7. **Verificación en dos pasos:** viene activada en Supabase (*Authentication › Multi-Factor*, TOTP). La primera vez que entres, la app te pedirá vincular una app de códigos (Google Authenticator, 1Password…). El administrador no puede usar la API sin ella.

### 2. En tu ordenador (local)

```bash
git clone https://github.com/daniirodriguez/personal-manager.git
cd personal-manager

# Base de datos local en Docker (puerto 5433)
cd backend
docker compose up -d

# Backend
cp .env.example .env          # rellena las variables (abajo)
npm install
npx prisma migrate deploy     # crea las tablas
npm run start:dev             # http://localhost:3000

# Frontend (en otra terminal)
cd frontend
cp .env.example .env.local    # rellena las variables (abajo)
npm install
npm run dev                   # http://localhost:3001
```

Variables mínimas para arrancar:

| Archivo | Variable | Valor |
|---|---|---|
| `backend/.env` | `DATABASE_URL`, `DIRECT_URL` | Ya vienen apuntando al Postgres de Docker |
| `backend/.env` | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Las del paso 1.2 |
| `backend/.env` | `CORS_ORIGINS` | `http://localhost:3001` |
| `backend/.env` | `VAULT_KEY` | Clave para cifrar las contraseñas de *Cuentas*. Genérala con `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` y guárdala: si la pierdes no podrás descifrarlas |
| `backend/.env` | `ISSUER_NAME`, `ISSUER_TAX_ID`, `ISSUER_ADDRESS` | Tus datos fiscales, que salen en las facturas |
| `frontend/.env.local` | `NEXT_PUBLIC_BACKEND_URL` | `http://localhost:3000` |
| `frontend/.env.local` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Las del paso 1.2 |

Las variables de correo (`RESEND_API_KEY`, `MAIL_FROM`, `MAIL_TO`) y `JOBS_SECRET` solo hacen falta para los avisos diarios. Cada variable está explicada en su `.env.example`.

Abre http://localhost:3001, entra con el usuario del paso 1.4 y vincula la verificación en dos pasos. Después sube tu logo desde el menú del perfil › **Logo**.

> Usa siempre una base de datos local o de pruebas para desarrollar: los comandos de Prisma actúan sobre la base de datos de `DATABASE_URL`.

### 3. En internet (remoto)

Una forma gratuita: la base de datos en Supabase, el backend en [Render](https://render.com) y el frontend en [Vercel](https://vercel.com).

1. **Base de datos.** En Supabase, *Connect › ORMs › Prisma* te da dos direcciones: la del *pooler* (puerto 6543, con `?pgbouncer=true`) para `DATABASE_URL` y la directa (puerto 5432) para `DIRECT_URL`. Crea las tablas una vez desde tu ordenador:

   ```bash
   cd backend
   DATABASE_URL="…6543…?pgbouncer=true" DIRECT_URL="…5432…" npx prisma migrate deploy
   ```

   Repite este comando cada vez que actualices el proyecto y haya migraciones nuevas, **antes** de desplegar el backend.

2. **Backend en Render.** *New › Web Service* desde tu copia del repositorio:
   - Root directory: `backend`
   - Build command: `npm install && npx prisma generate && npm run build`
   - Start command: `npm run start:prod`
   - Environment: las mismas variables de `backend/.env`, con las direcciones de Supabase del punto 1 y `CORS_ORIGINS` con la dirección de tu frontend en Vercel.

3. **Frontend en Vercel.** *Add New › Project* desde tu copia del repositorio:
   - Root directory: `frontend` (Vercel detecta Next.js)
   - Environment variables: `NEXT_PUBLIC_BACKEND_URL` (la dirección de Render, sin barra final), `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Vercel avisa de que las `NEXT_PUBLIC_` son visibles en el navegador: con estas tres es lo esperado, no son secretas.

4. **Supabase.** En *Authentication › URL Configuration* pon la dirección de Vercel como *Site URL*.

5. **Avisos diarios (opcional).** El archivo `.github/workflows/daily-jobs.yml` llama cada mañana a `/jobs/daily`. Cambia en él la dirección del backend por la tuya y añade el secreto `JOBS_SECRET` (el mismo que en Render) en *Settings › Secrets and variables › Actions* de tu repositorio. Sin Resend configurado, simplemente no se envían correos.

6. **Que no se duerma (opcional).** El plan gratuito de Render apaga el backend tras 15 minutos sin uso y tarda unos 30 segundos en volver. Un monitor gratuito de [UptimeRobot](https://uptimerobot.com) que visite la dirección del backend cada 5 minutos lo mantiene despierto.

### Personalizar

- **Logo:** menú del perfil › **Logo**. Sale en la barra superior, en el icono de la pestaña y del móvil y en las facturas en PDF.
- **Datos del emisor de las facturas:** variables `ISSUER_*` del backend.
- **Más usuarios:** créalos en Supabase y dales el rol `admin` o `guest` como en el paso 1.5.

## Pruebas

```bash
cd backend
npm test            # pruebas unitarias
npm run test:e2e    # pruebas de extremo a extremo (sin base de datos real)

cd ../frontend
npm run lint
npm run build
```

## Aviso

Es un proyecto personal. Los cálculos fiscales son una ayuda para llevar el negocio al día, no asesoramiento: contrasta siempre con tu gestoría.

## Licencia

[MIT](LICENSE)
