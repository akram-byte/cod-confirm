-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "upsellId" TEXT,
ADD COLUMN     "upsellPrice" INTEGER;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_upsellId_fkey" FOREIGN KEY ("upsellId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
