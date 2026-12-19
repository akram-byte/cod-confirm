-- Courier picked in Settings, with its keys (empty = keep using the server environment).
ALTER TABLE "Settings" ADD COLUMN     "courier" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "courierKeys" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "courierFromWilaya" INTEGER NOT NULL DEFAULT 0;
