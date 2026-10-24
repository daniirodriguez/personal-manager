-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('DISPONIBLE', 'ENVIO', 'PENDIENTE', 'VENDIDO', 'RESERVA');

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
    "sellDate" TIMESTAMP(3),
    "sellPlatform" TEXT,
    "sellPrice" DOUBLE PRECISION,
    "outboundCourier" TEXT,
    "outboundTracking" TEXT,
    "accrualDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'GUEST',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

