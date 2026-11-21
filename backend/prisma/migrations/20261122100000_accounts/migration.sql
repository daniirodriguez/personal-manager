-- Cuentas: titulares, líneas, medios de pago y cuentas. Los campos *Enc van cifrados (AES-256-GCM).

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('ENTRADAS', 'AMAZON', 'RAFFLES', 'VENTA', 'OTRA');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVA', 'VERIFICAR', 'BLOQUEADA', 'REPOSO');

-- CreateTable
CREATE TABLE "AccountHolder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountHolder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhoneLine" (
    "id" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "phone" TEXT,
    "operator" TEXT,
    "pinEnc" TEXT,
    "pukEnc" TEXT,
    "notes" TEXT,
    "holderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhoneLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentCard" (
    "id" TEXT NOT NULL,
    "bank" TEXT NOT NULL,
    "last4" TEXT,
    "expiry" TEXT,
    "numberEnc" TEXT,
    "cvvEnc" TEXT,
    "notes" TEXT,
    "holderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "platform" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "alias" TEXT,
    "passwordEnc" TEXT,
    "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVA',
    "address" TEXT,
    "lastUsedAt" DATE,
    "notes" TEXT,
    "holderId" TEXT,
    "lineId" TEXT,
    "cardId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Account_platform_idx" ON "Account"("platform");

-- AddForeignKey
ALTER TABLE "PhoneLine" ADD CONSTRAINT "PhoneLine_holderId_fkey" FOREIGN KEY ("holderId") REFERENCES "AccountHolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentCard" ADD CONSTRAINT "PaymentCard_holderId_fkey" FOREIGN KEY ("holderId") REFERENCES "AccountHolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_holderId_fkey" FOREIGN KEY ("holderId") REFERENCES "AccountHolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "PhoneLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "PaymentCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Supabase expone el esquema public por su API: sin políticas, RLS lo cierra.
ALTER TABLE "AccountHolder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PhoneLine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PaymentCard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Account" ENABLE ROW LEVEL SECURITY;
