-- Finanzas personales, inversiones y fotos del patrimonio.

-- CreateEnum
CREATE TYPE "FinAccountKind" AS ENUM ('BANCO', 'EFECTIVO', 'CREDITO', 'HUCHA', 'OTRO');

-- CreateEnum
CREATE TYPE "BudgetBlock" AS ENUM ('INGRESOS', 'VITALES', 'EXTRAORDINARIOS');

-- CreateEnum
CREATE TYPE "DebtDirection" AS ENUM ('DEBO', 'ME_DEBEN');

-- CreateEnum
CREATE TYPE "InvestmentKind" AS ENUM ('FONDO', 'ETF', 'CRIPTO', 'ACCION', 'OTRO');

-- CreateEnum
CREATE TYPE "PriceSource" AS ENUM ('KRAKEN', 'YAHOO', 'MANUAL');

-- CreateEnum
CREATE TYPE "InvestmentTxType" AS ENUM ('COMPRA', 'VENTA');

-- CreateTable
CREATE TABLE "FinAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "FinAccountKind" NOT NULL DEFAULT 'BANCO',
    "balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "balanceUpdatedAt" TIMESTAMP(3),
    "order" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetCategory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "block" "BudgetBlock" NOT NULL,
    "monthlyBudget" DOUBLE PRECISION,
    "order" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BudgetCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinEntry" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "date" DATE NOT NULL,
    "accountId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Debt" (
    "id" TEXT NOT NULL,
    "person" TEXT NOT NULL,
    "direction" "DebtDirection" NOT NULL,
    "total" DOUBLE PRECISION NOT NULL,
    "note" TEXT,
    "since" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Debt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DebtPayment" (
    "id" TEXT NOT NULL,
    "debtId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "date" DATE NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DebtPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestmentAsset" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "broker" TEXT NOT NULL,
    "kind" "InvestmentKind" NOT NULL,
    "isin" TEXT,
    "priceSource" "PriceSource" NOT NULL DEFAULT 'MANUAL',
    "quoteSymbol" TEXT,
    "lastPrice" DOUBLE PRECISION,
    "prevClose" DOUBLE PRECISION,
    "lastPriceAt" TIMESTAMP(3),
    "priceError" TEXT,
    "history" JSONB,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvestmentAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestmentTx" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "type" "InvestmentTxType" NOT NULL,
    "date" DATE NOT NULL,
    "units" DOUBLE PRECISION NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "fee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestmentTx_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WealthSnapshot" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "netWorth" DOUBLE PRECISION NOT NULL,
    "portfolio" DOUBLE PRECISION,
    "invested" DOUBLE PRECISION,
    "breakdown" JSONB,
    "source" TEXT NOT NULL DEFAULT 'diaria',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WealthSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinAccount_name_key" ON "FinAccount"("name");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetCategory_block_name_key" ON "BudgetCategory"("block", "name");

-- CreateIndex
CREATE INDEX "FinEntry_date_idx" ON "FinEntry"("date");

-- CreateIndex
CREATE INDEX "InvestmentTx_assetId_date_idx" ON "InvestmentTx"("assetId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "WealthSnapshot_date_key" ON "WealthSnapshot"("date");

-- AddForeignKey
ALTER TABLE "FinEntry" ADD CONSTRAINT "FinEntry_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "BudgetCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinEntry" ADD CONSTRAINT "FinEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtPayment" ADD CONSTRAINT "DebtPayment_debtId_fkey" FOREIGN KEY ("debtId") REFERENCES "Debt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentTx" ADD CONSTRAINT "InvestmentTx_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "InvestmentAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Supabase expone el esquema public por su API: sin políticas, RLS lo cierra.
ALTER TABLE "FinAccount" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BudgetCategory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FinEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Debt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DebtPayment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InvestmentAsset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InvestmentTx" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WealthSnapshot" ENABLE ROW LEVEL SECURITY;
