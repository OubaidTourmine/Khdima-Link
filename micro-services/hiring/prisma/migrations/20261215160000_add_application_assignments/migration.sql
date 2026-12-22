BEGIN;
CREATE TYPE "AssignmentState" AS ENUM ('UNASSIGNED', 'ASSIGNED', 'AWAITING_REASSIGNMENT', 'CLOSED');
CREATE TYPE "AssignmentAction" AS ENUM ('BASELINE', 'SHORTLISTED', 'MEMBERSHIP_ENDED', 'REASSIGNED', 'CLOSED');

ALTER TABLE "Application"
    ADD COLUMN "assignmentState" "AssignmentState" NOT NULL DEFAULT 'UNASSIGNED',
    ADD COLUMN "assignmentVersion" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "chatHandoffPending" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Application" SET
    "assignmentState" = CASE
        WHEN "status" IN ('ACCEPTED', 'REJECTED') THEN 'CLOSED'::"AssignmentState"
        WHEN "recruiterMembershipId" IS NOT NULL OR "recruiterId" IS NOT NULL THEN 'ASSIGNED'::"AssignmentState"
        ELSE 'AWAITING_REASSIGNMENT'::"AssignmentState"
    END,
    "assignmentVersion" = 1
WHERE "status" IN ('ACCEPTED', 'REJECTED')
    OR "recruiterUserId" IS NOT NULL OR "recruiterId" IS NOT NULL;

CREATE TABLE "EndedMembership" (
    "membershipId" UUID PRIMARY KEY,
    "eventId" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EndedMembership_eventId_key" ON "EndedMembership"("eventId");

CREATE TABLE "ApplicationAssignmentHistory" (
    "id" SERIAL PRIMARY KEY,
    "applicationId" INTEGER NOT NULL,
    "previousRecruiterId" UUID,
    "previousMembershipId" UUID,
    "newRecruiterId" UUID,
    "newMembershipId" UUID,
    "actorUserId" UUID,
    "action" "AssignmentAction" NOT NULL,
    "version" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApplicationAssignmentHistory_applicationId_fkey"
        FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ApplicationAssignmentHistory_applicationId_version_key"
    ON "ApplicationAssignmentHistory"("applicationId", "version");

INSERT INTO "ApplicationAssignmentHistory" ("applicationId", "newRecruiterId", "newMembershipId", "action", "version")
SELECT "id", "recruiterUserId", "recruiterMembershipId", 'BASELINE', "assignmentVersion"
FROM "Application" WHERE "assignmentVersion" > 0;

CREATE INDEX "Application_assignment_queue_idx" ON "Application"("recruiterCompanyId", "assignmentState", "createdAt", "id");
CREATE INDEX "Application_recruiterMembershipId_idx" ON "Application"("recruiterMembershipId");
COMMIT;
