BEGIN;

LOCK TABLE "CompanyMember" IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "CompanyMember" GROUP BY "identityUserId" HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'Recruiters with multiple company memberships block this migration'
            USING HINT = 'Run prisma/check-membership-conflicts.sql to report the conflicting recruiter UUIDs and company IDs.';
    END IF;
END $$;

CREATE UNIQUE INDEX "CompanyMember_identityUserId_key" ON "CompanyMember"("identityUserId");
DROP INDEX "CompanyMember_identityUserId_idx";

COMMIT;
