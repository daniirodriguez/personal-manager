-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "invoiceLinkId" TEXT;

-- CreateIndex
CREATE INDEX "Product_invoiceLinkId_idx" ON "Product"("invoiceLinkId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_invoiceLinkId_fkey" FOREIGN KEY ("invoiceLinkId") REFERENCES "SaleInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

