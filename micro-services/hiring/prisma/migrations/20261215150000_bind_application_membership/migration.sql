ALTER TABLE "Application"
    ADD COLUMN "recruiterMembershipId" UUID,
    ADD COLUMN "recruiterCompanyId" INTEGER;

CREATE TABLE "AssignmentBindingCutover" (
    "id" INTEGER PRIMARY KEY,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
