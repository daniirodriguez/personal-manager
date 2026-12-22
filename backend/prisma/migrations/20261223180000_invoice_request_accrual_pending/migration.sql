-- CreateEnum
CREATE TYPE "PurchaseInvoiceRequest" AS ENUM ('PEDIDA', 'NO_DISPONIBLE');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "accrualPending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "invoiceRequest" "PurchaseInvoiceRequest",
ADD COLUMN     "invoiceRequestNote" TEXT;

