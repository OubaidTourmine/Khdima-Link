ALTER TABLE "MembershipOutbox" ALTER COLUMN "membershipId" DROP NOT NULL;
ALTER TABLE "CompanyInvitation" ALTER COLUMN "recruiterUserId" DROP NOT NULL,
    ADD COLUMN "pendingEmailHash" TEXT,
    ADD CONSTRAINT "CompanyInvitation_recipient" CHECK (num_nonnulls("recruiterUserId", "pendingEmailHash") = 1);
CREATE UNIQUE INDEX "CompanyInvitation_pending_email_key"
    ON "CompanyInvitation"("pendingEmailHash", "companyId") WHERE "status" = 'PENDING';
