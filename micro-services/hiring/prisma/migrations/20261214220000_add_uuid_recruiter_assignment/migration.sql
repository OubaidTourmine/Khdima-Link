ALTER TABLE "Application"
    ADD COLUMN "recruiterUserId" UUID,
    ADD CONSTRAINT "Application_at_most_one_recruiter_assignment"
        CHECK ("recruiterId" IS NULL OR "recruiterUserId" IS NULL);
