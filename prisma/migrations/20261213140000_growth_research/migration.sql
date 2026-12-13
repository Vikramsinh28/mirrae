-- CreateEnum
CREATE TYPE "LeadResearchStatus" AS ENUM ('OK', 'BLOCKED', 'FAILED');

-- AlterEnum
ALTER TYPE "LeadEventType" ADD VALUE 'RESEARCHED';

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "companyStatus" TEXT,
ADD COLUMN     "researchedAt" TIMESTAMP(3),
ADD COLUMN     "score" INTEGER;

-- CreateTable
CREATE TABLE "LeadResearch" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "leadId" UUID NOT NULL,
    "status" "LeadResearchStatus" NOT NULL,
    "facts" JSONB NOT NULL,
    "summary" TEXT,
    "score" INTEGER,
    "breakdown" JSONB NOT NULL,
    "sourceUrls" TEXT[],
    "adminId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadResearch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LeadResearch_leadId_createdAt_idx" ON "LeadResearch"("leadId", "createdAt");

-- AddForeignKey
ALTER TABLE "LeadResearch" ADD CONSTRAINT "LeadResearch_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;

