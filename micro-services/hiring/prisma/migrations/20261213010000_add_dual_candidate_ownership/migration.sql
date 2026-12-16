BEGIN;

LOCK TABLE "Application", "CV" IN ACCESS EXCLUSIVE MODE;

-- Existing rows must already have integer owners. Report any schema or data drift before the DDL.
DO $$
DECLARE
    ownerless_applications integer[] := ARRAY(SELECT "id" FROM "Application" WHERE "candidateId" IS NULL ORDER BY "id");
    ownerless_cvs integer[] := ARRAY(SELECT "id" FROM "CV" WHERE "candidateId" IS NULL ORDER BY "id");
BEGIN
    IF cardinality(ownerless_applications) > 0 OR cardinality(ownerless_cvs) > 0 THEN
        RAISE EXCEPTION 'Missing legacy candidate owners for Application IDs % and CV IDs %',
            ownerless_applications, ownerless_cvs;
    END IF;
END $$;

ALTER TABLE "Application"
    ADD COLUMN "candidateUserId" UUID,
    ALTER COLUMN "candidateId" DROP NOT NULL,
    ADD CONSTRAINT "Application_exactly_one_candidate_owner"
        CHECK (("candidateId" IS NULL) <> ("candidateUserId" IS NULL));

ALTER TABLE "CV"
    ADD COLUMN "candidateUserId" UUID,
    ALTER COLUMN "candidateId" DROP NOT NULL,
    ADD CONSTRAINT "CV_exactly_one_candidate_owner"
        CHECK (("candidateId" IS NULL) <> ("candidateUserId" IS NULL));

CREATE UNIQUE INDEX "Application_candidateUserId_jobId_key" ON "Application"("candidateUserId", "jobId");

COMMIT;
