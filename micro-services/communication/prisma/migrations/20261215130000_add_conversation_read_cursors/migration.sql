BEGIN;

ALTER TABLE "Conversation"
    ADD COLUMN "candidateLastReadMessageId" INTEGER,
    ADD COLUMN "recruiterLastReadMessageId" INTEGER;

CREATE INDEX "Message_conversationId_createdAt_id_idx" ON "Message"("conversationId", "createdAt", "id");
DROP INDEX "Message_conversationId_createdAt_idx";

COMMIT;
