ALTER TABLE "MembershipOutbox"
    ADD COLUMN "attemptCount" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ADD COLUMN "leaseUntil" TIMESTAMP(3),
    ADD COLUMN "claimToken" UUID,
    ADD COLUMN "lastError" TEXT;
CREATE INDEX "MembershipOutbox_due_idx" ON "MembershipOutbox" ("nextAttemptAt", "createdAt");
