-- CreateEnum
CREATE TYPE "StockReason" AS ENUM ('RECEIVED', 'COUNTED', 'LOST', 'SHIPPED', 'RETURNED', 'CORRECTED');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "lowStockAt" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "stopWhenOut" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "trackStock" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "variantId" TEXT;

-- CreateTable
CREATE TABLE "ProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "size" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "lowAlertedAt" TIMESTAMP(3),

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMove" (
    "id" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "stockAfter" INTEGER NOT NULL,
    "reason" "StockReason" NOT NULL,
    "orderId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductPhoto" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "thumb" BYTEA NOT NULL,
    "color" TEXT NOT NULL DEFAULT '',
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductOffer" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,

    CONSTRAINT "ProductOffer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_productId_size_color_key" ON "ProductVariant"("productId", "size", "color");

-- CreateIndex
CREATE INDEX "StockMove_variantId_createdAt_idx" ON "StockMove"("variantId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMove_orderId_idx" ON "StockMove"("orderId");

-- CreateIndex
CREATE INDEX "ProductPhoto_productId_position_idx" ON "ProductPhoto"("productId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ProductOffer_productId_quantity_key" ON "ProductOffer"("productId", "quantity");

-- CreateIndex
CREATE INDEX "OrderItem_variantId_idx" ON "OrderItem"("variantId");

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMove" ADD CONSTRAINT "StockMove_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMove" ADD CONSTRAINT "StockMove_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductPhoto" ADD CONSTRAINT "ProductPhoto_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductOffer" ADD CONSTRAINT "ProductOffer_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Every product has at least one variant (no size, no colour); past order lines point to it.
INSERT INTO "ProductVariant" ("id", "productId") SELECT gen_random_uuid()::text, "id" FROM "Product";
UPDATE "OrderItem" i SET "variantId" = v."id" FROM "ProductVariant" v WHERE v."productId" = i."productId";

-- ---------------------------------------------------------------------------
-- The shelf follows the orders. Done in the database because orders change status in many places
-- (by hand, in bulk, courier sync, undo): whichever one it is, the stock moves once, with it.
--   out = the parcel is gone (SHIPPED or DELIVERED); anything else = the pieces are on the shelf.
-- Only the change counts, so a parcel sent before the first count adds its pieces when it returns.
-- Products without trackStock are left alone.
-- ---------------------------------------------------------------------------

CREATE FUNCTION stock_move("variant" text, "delta" integer, "why" "StockReason", "ord" text) RETURNS void AS $$
DECLARE left_now integer;
BEGIN
  IF "delta" = 0 OR "variant" IS NULL THEN RETURN; END IF;
  UPDATE "ProductVariant" v SET "stock" = v."stock" + "delta"
    FROM "Product" p
    WHERE v."id" = "variant" AND p."id" = v."productId" AND p."trackStock"
    RETURNING v."stock" INTO left_now;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO "StockMove" ("id", "variantId", "delta", "stockAfter", "reason", "orderId", "createdAt")
    VALUES (gen_random_uuid()::text, "variant", "delta", left_now, "why", "ord", clock_timestamp() AT TIME ZONE 'UTC');
END $$ LANGUAGE plpgsql;

CREATE FUNCTION stock_on_order_status() RETURNS trigger AS $$
DECLARE
  was_out boolean := OLD."status" IN ('SHIPPED', 'DELIVERED');
  is_out  boolean := NEW."status" IN ('SHIPPED', 'DELIVERED');
  line record;
BEGIN
  IF was_out = is_out THEN RETURN NULL; END IF;
  -- Same order of variants every time, so two bulk actions at once can't block each other.
  FOR line IN SELECT "variantId", SUM("quantity")::integer AS n FROM "OrderItem"
              WHERE "orderId" = NEW."id" AND "variantId" IS NOT NULL GROUP BY "variantId" ORDER BY "variantId" LOOP
    IF is_out THEN
      PERFORM stock_move(line."variantId", -line.n, CASE WHEN OLD."status" = 'RETURNED' THEN 'CORRECTED' ELSE 'SHIPPED' END::"StockReason", NEW."id");
    ELSE
      PERFORM stock_move(line."variantId", line.n, CASE WHEN NEW."status" = 'RETURNED' THEN 'RETURNED' ELSE 'CORRECTED' END::"StockReason", NEW."id");
    END IF;
  END LOOP;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER stock_on_order_status AFTER UPDATE OF "status" ON "Order"
  FOR EACH ROW WHEN (OLD."status" IS DISTINCT FROM NEW."status") EXECUTE FUNCTION stock_on_order_status();

-- The lines of an order that is already out were edited (another size, another quantity).
CREATE FUNCTION stock_on_order_item() RETURNS trigger AS $$
DECLARE ord text := CASE WHEN TG_OP = 'DELETE' THEN OLD."orderId" ELSE NEW."orderId" END;
BEGIN
  -- Not found: the whole order is being deleted, its history goes with it.
  PERFORM 1 FROM "Order" WHERE "id" = ord AND "status" IN ('SHIPPED', 'DELIVERED');
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' AND OLD."variantId" IS NOT DISTINCT FROM NEW."variantId" THEN
    PERFORM stock_move(NEW."variantId", OLD."quantity" - NEW."quantity", 'CORRECTED', ord);
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' THEN PERFORM stock_move(OLD."variantId", OLD."quantity", 'CORRECTED', ord); END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM stock_move(NEW."variantId", -NEW."quantity", 'CORRECTED', ord); END IF;
  RETURN NULL;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER stock_on_order_item AFTER INSERT OR DELETE OR UPDATE OF "variantId", "quantity" ON "OrderItem"
  FOR EACH ROW EXECUTE FUNCTION stock_on_order_item();
