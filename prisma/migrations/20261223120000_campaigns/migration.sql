-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "adName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "campaign" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "OrderDraft" ADD COLUMN     "adName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "campaign" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "CampaignAdSpend" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "campaign" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampaignAdSpend_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CampaignAdSpend_date_campaign_key" ON "CampaignAdSpend"("date", "campaign");
