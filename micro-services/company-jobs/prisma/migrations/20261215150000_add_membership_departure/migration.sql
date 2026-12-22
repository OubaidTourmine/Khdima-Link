BEGIN;
ALTER TABLE "CompanyMember"
    ADD COLUMN "membershipId" UUID NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN "joinedAt" TIMESTAMP(3);
ALTER TABLE "CompanyMember" ALTER COLUMN "joinedAt" SET DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX "CompanyMember_membershipId_key" ON "CompanyMember"("membershipId");

CREATE TABLE "MembershipDeparture" (
    "membershipId" UUID PRIMARY KEY,
    "companyId" INTEGER NOT NULL,
    "identityUserId" UUID NOT NULL,
    "actorUserId" UUID NOT NULL,
    "role" "CompanyRole" NOT NULL,
    "departedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "MembershipOutbox" (
    "id" UUID PRIMARY KEY,
    "membershipId" UUID NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "deliveredAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "MembershipOutbox_membershipId_key" ON "MembershipOutbox"("membershipId");
CREATE INDEX "MembershipOutbox_deliveredAt_createdAt_idx" ON "MembershipOutbox"("deliveredAt", "createdAt");
COMMIT;
