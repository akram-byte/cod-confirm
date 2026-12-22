-- Why an order was cancelled (one tap on the call screen), counted in Stats.
CREATE TYPE "CancelReason" AS ENUM ('PRICE', 'CHANGED_MIND', 'WRONG_NUMBER', 'DUPLICATE', 'FAKE', 'OTHER');
ALTER TABLE "Order" ADD COLUMN "cancelReason" "CancelReason";

-- What the order looked like before the call, so a wrong click can be undone.
ALTER TABLE "CallLog" ADD COLUMN "prevStatus" "OrderStatus", ADD COLUMN "prevCallbackAt" TIMESTAMP(3);

-- "Get started" checklist on the home page.
ALTER TABLE "Settings" ADD COLUMN "feesCheckedAt" TIMESTAMP(3), ADD COLUMN "setupHidden" BOOLEAN NOT NULL DEFAULT false;
-- Sellers already working with the app don't need it.
UPDATE "Settings" SET "setupHidden" = true WHERE EXISTS (SELECT 1 FROM "Order");
