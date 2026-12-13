-- CreateEnum
CREATE TYPE "OutreachDirection" AS ENUM ('OUT', 'IN');

-- CreateEnum
CREATE TYPE "OutreachStatus" AS ENUM ('DRAFT', 'APPROVED', 'SENDING', 'SENT', 'FAILED', 'SKIPPED', 'RECEIVED', 'BOUNCED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LeadEventType" ADD VALUE 'EMAIL_DRAFTED';
ALTER TYPE "LeadEventType" ADD VALUE 'EMAIL_APPROVED';
ALTER TYPE "LeadEventType" ADD VALUE 'EMAIL_SKIPPED';
ALTER TYPE "LeadEventType" ADD VALUE 'EMAIL_SENT';
ALTER TYPE "LeadEventType" ADD VALUE 'EMAIL_FAILED';

-- AlterTable
ALTER TABLE "LeadContact" ADD COLUMN     "bouncedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OutreachMessage" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "leadId" UUID NOT NULL,
    "contactId" UUID,
    "direction" "OutreachDirection" NOT NULL,
    "step" INTEGER NOT NULL DEFAULT 1,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "OutreachStatus" NOT NULL,
    "messageId" TEXT,
    "inReplyTo" TEXT,
    "error" TEXT,
    "createdById" INTEGER,
    "approvedById" INTEGER,
    "approvedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutreachMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutreachSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "pauseNote" TEXT,
    "dailyCap" INTEGER NOT NULL DEFAULT 10,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OutreachSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OutreachMessage_messageId_key" ON "OutreachMessage"("messageId");

-- CreateIndex
CREATE INDEX "OutreachMessage_status_approvedAt_idx" ON "OutreachMessage"("status", "approvedAt");

-- CreateIndex
CREATE INDEX "OutreachMessage_leadId_createdAt_idx" ON "OutreachMessage"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "OutreachMessage_sentAt_idx" ON "OutreachMessage"("sentAt");

-- AddForeignKey
ALTER TABLE "OutreachMessage" ADD CONSTRAINT "OutreachMessage_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutreachMessage" ADD CONSTRAINT "OutreachMessage_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "LeadContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

