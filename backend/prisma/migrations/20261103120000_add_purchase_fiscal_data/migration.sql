CREATE TYPE "PurchaseFiscalRegime" AS ENUM (
  'REBU', 'GENERAL_21', 'CUSTOM_VAT', 'IMPORT_EXEMPT', 'VAT_0'
);

ALTER TABLE "Product"
ADD COLUMN "purchaseFiscalRegime" "PurchaseFiscalRegime",
ADD COLUMN "purchaseVatRate" DOUBLE PRECISION;

ALTER TABLE "Product" ADD CONSTRAINT "Product_purchaseVatRate_check"
CHECK (
  ("purchaseFiscalRegime" IS NOT NULL AND "purchaseFiscalRegime" = 'CUSTOM_VAT' AND "purchaseVatRate" IS NOT NULL
    AND "purchaseVatRate" >= 0 AND "purchaseVatRate" <= 100)
  OR (("purchaseFiscalRegime" IS NULL OR "purchaseFiscalRegime" <> 'CUSTOM_VAT')
    AND "purchaseVatRate" IS NULL)
);
