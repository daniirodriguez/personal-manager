-- Secciones de Cuentas: cada plataforma pasa a ser una sección propia.
-- Conserva las cuentas: se crea una sección por cada plataforma existente
-- (con el tipo más frecuente de sus cuentas) y se les asigna.

CREATE TABLE "AccountSection" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountSection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AccountSection_name_key" ON "AccountSection"("name");

INSERT INTO "AccountSection" ("id", "name", "type", "updatedAt")
SELECT gen_random_uuid()::text, "platform", mode() WITHIN GROUP (ORDER BY "type"), CURRENT_TIMESTAMP
FROM "Account"
GROUP BY "platform";

ALTER TABLE "Account" ADD COLUMN "sectionId" TEXT;

UPDATE "Account" a
SET "sectionId" = s."id"
FROM "AccountSection" s
WHERE s."name" = a."platform";

ALTER TABLE "Account" ALTER COLUMN "sectionId" SET NOT NULL;

DROP INDEX "Account_platform_idx";
ALTER TABLE "Account" DROP COLUMN "platform", DROP COLUMN "type";

CREATE INDEX "Account_sectionId_idx" ON "Account"("sectionId");

ALTER TABLE "Account" ADD CONSTRAINT "Account_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "AccountSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Supabase expone el esquema public por su API: sin políticas, RLS lo cierra.
ALTER TABLE "AccountSection" ENABLE ROW LEVEL SECURITY;
