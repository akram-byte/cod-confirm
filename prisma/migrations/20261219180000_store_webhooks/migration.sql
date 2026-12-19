-- Online stores (Shopify, WooCommerce) sending their orders by webhook.
ALTER TYPE "OrderSource" ADD VALUE 'SHOPIFY';
ALTER TYPE "OrderSource" ADD VALUE 'WOOCOMMERCE';

ALTER TABLE "Order" ADD COLUMN "externalId" TEXT, ADD COLUMN "addressCheck" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "Order_source_externalId_key" ON "Order"("source", "externalId");

ALTER TABLE "Settings" ADD COLUMN "shopifySecret" TEXT NOT NULL DEFAULT '', ADD COLUMN "wooSecret" TEXT NOT NULL DEFAULT '', ADD COLUMN "shopifyLastAt" TIMESTAMP(3), ADD COLUMN "wooLastAt" TIMESTAMP(3);
