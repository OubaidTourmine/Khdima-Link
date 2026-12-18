BEGIN;

ALTER TABLE "Conversation"
    ADD COLUMN "candidateUserId" UUID,
    ADD COLUMN "recruiterUserId" UUID,
    ALTER COLUMN "candidateId" DROP NOT NULL,
    ALTER COLUMN "recruiterId" DROP NOT NULL,
    ADD CONSTRAINT "Conversation_one_participant_pair" CHECK (
        ("candidateId" IS NOT NULL AND "recruiterId" IS NOT NULL AND
         "candidateUserId" IS NULL AND "recruiterUserId" IS NULL)
        OR
        ("candidateId" IS NULL AND "recruiterId" IS NULL AND
         "candidateUserId" IS NOT NULL AND "recruiterUserId" IS NOT NULL)
    );

ALTER TABLE "Message"
    ADD COLUMN "senderUserId" UUID,
    ALTER COLUMN "senderId" DROP NOT NULL,
    ADD CONSTRAINT "Message_one_sender" CHECK (("senderId" IS NULL) <> ("senderUserId" IS NULL));

CREATE INDEX "Conversation_candidateUserId_idx" ON "Conversation"("candidateUserId");
CREATE INDEX "Conversation_recruiterUserId_idx" ON "Conversation"("recruiterUserId");

COMMIT;
