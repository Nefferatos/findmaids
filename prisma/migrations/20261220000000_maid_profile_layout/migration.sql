-- Maid profile layout: persist the enquiry→maid link, a public profile view
-- counter, and user shortlists. Fully additive; existing rows keep working.

ALTER TABLE "Maid" ADD COLUMN IF NOT EXISTS "viewCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Enquiry" ADD COLUMN IF NOT EXISTS "maidId" TEXT;

CREATE TABLE IF NOT EXISTS "Shortlist" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "maidId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Shortlist_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Shortlist_userId_maidId_key" ON "Shortlist"("userId", "maidId");
CREATE INDEX IF NOT EXISTS "Shortlist_userId_createdAt_idx" ON "Shortlist"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "Shortlist_maidId_idx" ON "Shortlist"("maidId");
CREATE INDEX IF NOT EXISTS "Enquiry_maidId_idx" ON "Enquiry"("maidId");

ALTER TABLE "Enquiry"
    ADD CONSTRAINT "Enquiry_maidId_fkey" FOREIGN KEY ("maidId") REFERENCES "Maid"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Shortlist"
    ADD CONSTRAINT "Shortlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Shortlist"
    ADD CONSTRAINT "Shortlist_maidId_fkey" FOREIGN KEY ("maidId") REFERENCES "Maid"("id") ON DELETE CASCADE ON UPDATE CASCADE;