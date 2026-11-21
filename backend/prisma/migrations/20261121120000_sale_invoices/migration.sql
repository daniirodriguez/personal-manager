-- Facturas de venta: tabla de facturas emitidas y contador por serie.

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('SIMPLIFICADA', 'COMPLETA');

-- CreateTable
CREATE TABLE "InvoiceSeries" (
    "series" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvoiceSeries_pkey" PRIMARY KEY ("series")
);

-- CreateTable
CREATE TABLE "SaleInvoice" (
    "id" TEXT NOT NULL,
    "series" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "fullNumber" TEXT NOT NULL,
    "type" "InvoiceType" NOT NULL,
    "issueDate" DATE NOT NULL,
    "operationDate" DATE NOT NULL,
    "productId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "sku" TEXT,
    "size" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "total" DOUBLE PRECISION NOT NULL,
    "fiscalRegime" "FiscalRegime" NOT NULL,
    "exportDestination" "ExportDestination",
    "vatRate" DOUBLE PRECISION,
    "baseAmount" DOUBLE PRECISION,
    "vatAmount" DOUBLE PRECISION,
    "paymentMethod" TEXT,
    "platform" TEXT,
    "buyerName" TEXT,
    "buyerTaxId" TEXT,
    "buyerAddress" TEXT,
    "buyerCountry" TEXT,
    "issuerName" TEXT NOT NULL,
    "issuerTaxId" TEXT NOT NULL,
    "issuerAddress" TEXT NOT NULL,
    "pdfPath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SaleInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SaleInvoice_fullNumber_key" ON "SaleInvoice"("fullNumber");

-- CreateIndex
CREATE INDEX "SaleInvoice_productId_idx" ON "SaleInvoice"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "SaleInvoice_series_number_key" ON "SaleInvoice"("series", "number");

-- AddForeignKey
ALTER TABLE "SaleInvoice" ADD CONSTRAINT "SaleInvoice_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Supabase expone el esquema public por su API: sin políticas, RLS lo cierra.
ALTER TABLE "InvoiceSeries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SaleInvoice" ENABLE ROW LEVEL SECURITY;

-- Series iniciales. FG continúa la numeración de las facturas completas ya
-- emitidas fuera del ERP (la última fue FG-0004). FS es nueva.
INSERT INTO "InvoiceSeries" ("series", "lastNumber") VALUES ('FG', 4), ('FS', 0);
