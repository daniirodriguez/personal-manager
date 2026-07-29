-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('DISPONIBLE', 'ENVIO', 'PENDIENTE_COBRO', 'VENDIDO', 'PENDIENTE_DEVOLUCION', 'DEVUELTO', 'RESERVA_POR_PAGAR', 'RESERVA_PAGADA');

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "size" DOUBLE PRECISION,
    "purchasePrice" DOUBLE PRECISION NOT NULL,
    "status" "ProductStatus" NOT NULL DEFAULT 'DISPONIBLE',
    "location" TEXT NOT NULL,
    "inboundCourier" TEXT,
    "inboundTracking" TEXT,
    "sellDate" TIMESTAMP(3),
    "sellPrice" DOUBLE PRECISION,
    "outboundCourier" TEXT,
    "outboundTracking" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");
