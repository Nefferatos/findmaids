CREATE TABLE IF NOT EXISTS "SavedSearch" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "agencyId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SavedSearch_email_idx" ON "SavedSearch"("email");
CREATE INDEX IF NOT EXISTS "SavedSearch_agencyId_idx" ON "SavedSearch"("agencyId");
CREATE INDEX IF NOT EXISTS "SavedSearch_createdAt_idx" ON "SavedSearch"("createdAt");

ALTER TABLE "SavedSearch"
    ADD CONSTRAINT "SavedSearch_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE SET NULL ON UPDATE CASCADE;