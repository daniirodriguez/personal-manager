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

## Puesta en marcha en local

Requisitos: Node.js 20 o superior, Docker (para la base de datos local) y un proyecto de Supabase.

```bash
# 1. Base de datos local
cd backend
docker compose up -d

# 2. Backend
cp .env.example .env          # rellena las variables (ver comentarios del archivo)
npm install
npx prisma migrate deploy     # crea las tablas en la base de datos local
npm run start:dev             # http://localhost:3000

# 3. Frontend (en otra terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev                   # http://localhost:3001
```

Usa siempre una base de datos local o de pruebas para desarrollar: los comandos de Prisma actúan sobre la base de datos de `DATABASE_URL`.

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
