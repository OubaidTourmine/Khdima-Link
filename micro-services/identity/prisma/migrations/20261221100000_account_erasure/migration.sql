BEGIN;
CREATE TABLE "AccountErasure" ("userId" TEXT PRIMARY KEY, "pending" BOOLEAN NOT NULL DEFAULT true, "updatedAt" TIMESTAMP(3) NOT NULL);
CREATE INDEX "AccountErasure_pending_updatedAt_idx" ON "AccountErasure" ("pending", "updatedAt");
INSERT INTO "AccountErasure" ("userId", "updatedAt") SELECT id, CURRENT_TIMESTAMP FROM "User" WHERE status = 'DELETED';
DELETE FROM "User" WHERE status = 'DELETED';
COMMIT;
