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
CREATE TRIGGER reject_erased_account BEFORE INSERT OR UPDATE OF "senderUserId" ON "Message" FOR EACH ROW EXECUTE FUNCTION reject_erased_account_write('senderUserId');
CREATE TRIGGER reject_erased_account BEFORE INSERT OR UPDATE OF "candidateUserId", "recruiterUserId" ON "Conversation" FOR EACH ROW EXECUTE FUNCTION reject_erased_account_write('candidateUserId', 'recruiterUserId');
ALTER TABLE "Conversation" ADD COLUMN "participantErased" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Conversation" DROP CONSTRAINT "Conversation_one_participant_pair",
  ADD CONSTRAINT "Conversation_participants_or_erased" CHECK (
    (NOT "participantErased" AND (
      (num_nonnulls("candidateId", "recruiterId") = 2 AND num_nonnulls("candidateUserId", "recruiterUserId") = 0)
      OR (num_nonnulls("candidateId", "recruiterId") = 0 AND num_nonnulls("candidateUserId", "recruiterUserId") = 2)
    )) OR ("participantErased" AND num_nonnulls("candidateId", "recruiterId") = 0
          AND num_nonnulls("candidateUserId", "recruiterUserId") <= 1)
  );
ALTER TABLE "Message" ADD COLUMN "senderErased" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Message" DROP CONSTRAINT "Message_one_sender",
  ADD CONSTRAINT "Message_sender_or_erased" CHECK (
    num_nonnulls("senderId", "senderUserId") = CASE WHEN "senderErased" THEN 0 ELSE 1 END
  );
