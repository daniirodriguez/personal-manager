-- Baseline único (2026-11-21): sustituye a las cinco migraciones anteriores, que no
-- podían aplicarse en una base de datos vacía. Generado con
-- prisma migrate diff --from-empty --to-schema-datamodel y comprobado sin diferencias.

-- CreateEnum
CREATE TYPE "PurchaseFiscalRegime" AS ENUM ('REBU', 'GENERAL_21', 'CUSTOM_VAT', 'IMPORT_EXEMPT', 'VAT_0');

-- CreateEnum
CREATE TYPE "FiscalRegime" AS ENUM ('REBU', 'GENERAL_21', 'GENERAL_10', 'INTRACOMUNITARIA', 'EXPORTACION');

-- CreateEnum
CREATE TYPE "ExportDestination" AS ENUM ('CANARIAS', 'CEUTA_MELILLA', 'UNION_EUROPEA', 'ESTADOS_UNIDOS', 'OTRO_PAIS', 'OTRO');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('DISPONIBLE', 'ENVIO', 'PENDIENTE', 'VENDIDO', 'RESERVA', 'DEVOLUCION');

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "purchasePrice" DOUBLE PRECISION NOT NULL,
    "additionalPrice" DOUBLE PRECISION,
    "category" TEXT,
    "isPaid" BOOLEAN,
    "isCollected" BOOLEAN NOT NULL DEFAULT false,
    "facturaUrl" TEXT,
    "status" "ProductStatus" NOT NULL DEFAULT 'DISPONIBLE',
    "location" TEXT NOT NULL,
    "purchaseDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supplier" TEXT,
    "inboundCourier" TEXT,
    "inboundTracking" TEXT,
    "reservationReleaseDate" DATE,
    "reservationReminder20SentAt" TIMESTAMP(3),
    "sellDate" TIMESTAMP(3),
    "sellPlatform" TEXT,
    "sellPrice" DOUBLE PRECISION,
    "outboundCourier" TEXT,
    "outboundTracking" TEXT,
    "accrualDate" TIMESTAMP(3),
    "returnEligible" BOOLEAN NOT NULL DEFAULT false,
    "receivedDate" TIMESTAMP(3),
    "returnWindowDays" INTEGER,
    "returnDeadline" TIMESTAMP(3),
    "returnReminder7SentAt" TIMESTAMP(3),
    "returnReminder3SentAt" TIMESTAMP(3),
    "salePayout" DOUBLE PRECISION,
    "outboundShippingCost" DOUBLE PRECISION,
    "purchaseFiscalRegime" "PurchaseFiscalRegime",
    "purchaseVatRate" DOUBLE PRECISION,
    "fiscalRegime" "FiscalRegime",
    "exportDestination" "ExportDestination",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);


-- Objetos que Prisma no representa en schema.prisma: hay que conservarlos a mano.

-- IVA de compra personalizado: solo con CUSTOM_VAT y entre 0 y 100.
ALTER TABLE "Product" ADD CONSTRAINT "Product_purchaseVatRate_check"
CHECK (
  ("purchaseFiscalRegime" IS NOT NULL AND "purchaseFiscalRegime" = 'CUSTOM_VAT' AND "purchaseVatRate" IS NOT NULL
    AND "purchaseVatRate" >= 0 AND "purchaseVatRate" <= 100)
  OR (("purchaseFiscalRegime" IS NULL OR "purchaseFiscalRegime" <> 'CUSTOM_VAT')
    AND "purchaseVatRate" IS NULL)
);

-- Avisos de reservas: índice parcial para la revisión diaria.
CREATE INDEX "Product_reservation_reminder_idx"
ON "Product" ("reservationReleaseDate")
WHERE "status" = 'RESERVA' AND "reservationReminder20SentAt" IS NULL;

-- Supabase expone el esquema public por su API: sin políticas, RLS lo cierra.
-- El backend se conecta como propietario y no se ve afectado.
ALTER TABLE "Product" ENABLE ROW LEVEL SECURITY;
