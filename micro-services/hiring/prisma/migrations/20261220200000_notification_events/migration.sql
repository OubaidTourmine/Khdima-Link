ALTER TABLE "ApplicationStatusHistory" ADD COLUMN "pendingNotificationId" UUID;
CREATE INDEX "ApplicationStatusHistory_pending_idx" ON "ApplicationStatusHistory" ("createdAt", id)
    WHERE "pendingNotificationId" IS NOT NULL;
