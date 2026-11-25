-- CreateTable
CREATE TABLE "FinanceSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceSetting_pkey" PRIMARY KEY ("key")
);


-- Solo el backend (rol del servidor) accede a la tabla.
ALTER TABLE "FinanceSetting" ENABLE ROW LEVEL SECURITY;
