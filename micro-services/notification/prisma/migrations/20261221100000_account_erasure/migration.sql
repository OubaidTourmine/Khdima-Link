CREATE TABLE "ErasedAccount" ("userId" UUID PRIMARY KEY);
ALTER TABLE "Notification" ADD COLUMN "sourceUserId" TEXT;
CREATE INDEX "Notification_sourceUserId_idx" ON "Notification" ("sourceUserId");
UPDATE "Notification" SET "sourceUserId" = data->>'candidateUserId' WHERE type = 'NEW_APPLICATION';
-- Earlier message notifications did not record the sender UUID.
UPDATE "Notification" SET body = 'You received a message.' WHERE type = 'NEW_MESSAGE';
