ALTER TYPE "ApplicationStatus" ADD VALUE 'SUBMITTED' BEFORE 'UNDER_REVIEW';

ALTER TABLE "Application"
    ALTER COLUMN "applicationNote" TYPE VARCHAR(2000),
    ADD COLUMN "jobTitle" TEXT,
    ADD COLUMN "companyName" TEXT,
    ADD COLUMN "employmentType" TEXT,
    ADD COLUMN "location" TEXT;

CREATE TABLE "ApplicationStatusHistory" (
    "id" SERIAL NOT NULL,
    "applicationId" INTEGER NOT NULL,
    "fromStatus" "ApplicationStatus",
    "toStatus" "ApplicationStatus" NOT NULL,
    "changedBy" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationStatusHistory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ApplicationStatusHistory_applicationId_fkey"
        FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ApplicationStatusHistory_applicationId_createdAt_idx"
    ON "ApplicationStatusHistory"("applicationId", "createdAt");
