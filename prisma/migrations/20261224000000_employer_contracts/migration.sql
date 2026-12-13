-- CreateTable
CREATE TABLE "Employer" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "refCode" TEXT NOT NULL,
    "maid" JSONB NOT NULL,
    "agency" JSONB NOT NULL,
    "employer" JSONB NOT NULL,
    "spouse" JSONB NOT NULL,
    "familyMembers" JSONB NOT NULL,
    "notificationDate" JSONB NOT NULL,
    "documents" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployerDocument" (
    "id" TEXT NOT NULL,
    "agencyId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployerDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Employer_refCode_key" ON "Employer"("refCode");

-- CreateIndex
CREATE INDEX "Employer_agencyId_createdAt_idx" ON "Employer"("agencyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmployerDocument_storageKey_key" ON "EmployerDocument"("storageKey");

-- CreateIndex
CREATE INDEX "EmployerDocument_agencyId_createdAt_idx" ON "EmployerDocument"("agencyId", "createdAt");

-- AddForeignKey
ALTER TABLE "Employer" ADD CONSTRAINT "Employer_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Deny Supabase's public API access, matching 20261103000000_enable_rls.
ALTER TABLE "Employer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployerDocument" ENABLE ROW LEVEL SECURITY;