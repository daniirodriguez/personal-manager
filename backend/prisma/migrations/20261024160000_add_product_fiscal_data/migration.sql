CREATE TYPE "FiscalRegime" AS ENUM (
  'REBU',
  'GENERAL_21',
  'GENERAL_10',
  'INTRACOMUNITARIA',
  'EXPORTACION'
);

CREATE TYPE "ExportDestination" AS ENUM (
  'CANARIAS',
  'CEUTA_MELILLA',
  'UNION_EUROPEA',
  'ESTADOS_UNIDOS',
  'OTRO_PAIS',
  'OTRO'
);

ALTER TABLE "Product"
ADD COLUMN "salePayout" DOUBLE PRECISION,
ADD COLUMN "outboundShippingCost" DOUBLE PRECISION,
ADD COLUMN "fiscalRegime" "FiscalRegime",
ADD COLUMN "exportDestination" "ExportDestination";
