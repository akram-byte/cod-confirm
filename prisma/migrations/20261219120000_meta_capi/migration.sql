-- Meta Conversions API: token + test code in Settings, click data on the order.
ALTER TABLE "Settings" ADD COLUMN     "metaCapiToken" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "metaTestCode" TEXT NOT NULL DEFAULT '';

ALTER TABLE "Order" ADD COLUMN     "fbp" TEXT,
ADD COLUMN     "fbc" TEXT,
ADD COLUMN     "clientIp" TEXT,
ADD COLUMN     "userAgent" TEXT,
ADD COLUMN     "sourceUrl" TEXT,
ADD COLUMN     "metaSentAt" TIMESTAMP(3);
