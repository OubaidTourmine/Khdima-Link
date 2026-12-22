CREATE TABLE "ErasedAccount" ("userId" UUID PRIMARY KEY);

CREATE FUNCTION reject_erased_account_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE subject TEXT;
DECLARE previous JSONB := '{}';
BEGIN
  IF TG_OP = 'UPDATE' THEN previous := to_jsonb(OLD); END IF;
  FOR subject IN SELECT DISTINCT value FROM jsonb_each_text(to_jsonb(NEW))
        WHERE key = ANY(TG_ARGV) AND value IS NOT NULL
          AND value IS DISTINCT FROM previous->>key ORDER BY value
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(subject, 717));
    IF EXISTS (SELECT 1 FROM "ErasedAccount" WHERE "userId"::text = subject) THEN
      RAISE EXCEPTION 'Erased account reference' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
CREATE TRIGGER reject_erased_account BEFORE INSERT OR UPDATE OF "candidateUserId" ON "CV" FOR EACH ROW EXECUTE FUNCTION reject_erased_account_write('candidateUserId');
CREATE TRIGGER reject_erased_account BEFORE INSERT OR UPDATE OF "candidateUserId", "recruiterUserId", "decidedBy" ON "Application" FOR EACH ROW EXECUTE FUNCTION reject_erased_account_write('candidateUserId', 'recruiterUserId', 'decidedBy');
CREATE TRIGGER reject_erased_account BEFORE INSERT OR UPDATE OF "changedBy" ON "ApplicationStatusHistory" FOR EACH ROW EXECUTE FUNCTION reject_erased_account_write('changedBy');
CREATE TRIGGER reject_erased_account BEFORE INSERT OR UPDATE OF "previousRecruiterId", "newRecruiterId", "actorUserId" ON "ApplicationAssignmentHistory" FOR EACH ROW EXECUTE FUNCTION reject_erased_account_write('previousRecruiterId', 'newRecruiterId', 'actorUserId');
CREATE TRIGGER reject_erased_account BEFORE INSERT OR UPDATE OF "scheduledBy" ON "Interview" FOR EACH ROW EXECUTE FUNCTION reject_erased_account_write('scheduledBy');
ALTER TABLE "Application" ALTER COLUMN "cvId" DROP NOT NULL;
ALTER TABLE "Interview" ALTER COLUMN "scheduledBy" DROP NOT NULL;
CREATE TABLE "ErasedCvFile" ("storageKey" TEXT PRIMARY KEY, "userId" UUID NOT NULL);
CREATE INDEX "ErasedCvFile_userId_idx" ON "ErasedCvFile" ("userId");
ALTER TABLE "Application" ADD COLUMN "candidateErased" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Application" DROP CONSTRAINT "Application_exactly_one_candidate_owner",
  ADD CONSTRAINT "Application_candidate_owner_or_erased" CHECK (
    num_nonnulls("candidateId", "candidateUserId") = CASE WHEN "candidateErased" THEN 0 ELSE 1 END
  );
