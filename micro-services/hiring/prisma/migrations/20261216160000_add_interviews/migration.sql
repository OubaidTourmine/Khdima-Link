CREATE TYPE "InterviewStatus" AS ENUM ('SCHEDULED', 'COMPLETED');
CREATE TYPE "InterviewFormat" AS ENUM ('VIDEO', 'IN_PERSON');

ALTER TABLE "Application"
    ADD COLUMN "candidateName" TEXT,
    ADD COLUMN "candidateAvatarUrl" TEXT,
    ADD COLUMN "decidedAt" TIMESTAMP(3),
    ADD COLUMN "decidedBy" TEXT;

CREATE TABLE "Interview" (
    "id" SERIAL PRIMARY KEY,
    "applicationId" INTEGER NOT NULL REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "status" "InterviewStatus" NOT NULL DEFAULT 'SCHEDULED',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "timezone" TEXT NOT NULL,
    "format" "InterviewFormat" NOT NULL,
    "meetingUrl" TEXT,
    "location" TEXT,
    "scheduledBy" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL
);

CREATE UNIQUE INDEX "Interview_applicationId_key" ON "Interview"("applicationId");
CREATE INDEX "Interview_status_startsAt_idx" ON "Interview"("status", "startsAt");
