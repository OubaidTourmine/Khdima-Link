CREATE TYPE "CompanyInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'EXPIRED');

CREATE TABLE "CompanyInvitation" (
    "id" UUID NOT NULL,
    "companyId" INTEGER NOT NULL,
    "recruiterUserId" UUID NOT NULL,
    "invitedByUserId" UUID NOT NULL,
    "status" "CompanyInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "respondedAt" TIMESTAMP(3),
    CONSTRAINT "CompanyInvitation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CompanyInvitation_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "CompanyInvitation_companyId_createdAt_idx" ON "CompanyInvitation"("companyId", "createdAt");
CREATE INDEX "CompanyInvitation_recruiterUserId_status_idx" ON "CompanyInvitation"("recruiterUserId", "status");
CREATE UNIQUE INDEX "CompanyInvitation_pending_recipient_key"
    ON "CompanyInvitation"("companyId", "recruiterUserId") WHERE "status" = 'PENDING';
