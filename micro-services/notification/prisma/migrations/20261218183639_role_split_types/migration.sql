-- Remove legacy application outcome notifications that have no target type.
BEGIN;
DELETE FROM "Notification"
WHERE "type" IN ('APPLICATION_ACCEPTED'::"NotificationType", 'APPLICATION_REJECTED'::"NotificationType");

-- Preserve submitted application rows under their new recruiter-facing type.
ALTER TYPE "NotificationType" RENAME VALUE 'APPLICATION_SUBMITTED' TO 'NEW_APPLICATION';

-- Rebuild the enum to add INTERVIEW_UPDATED and remove the legacy values.
CREATE TYPE "NotificationType_new" AS ENUM ('NEW_APPLICATION', 'INTERVIEW_SCHEDULED', 'INTERVIEW_UPDATED', 'NEW_MESSAGE');
ALTER TABLE "Notification" ALTER COLUMN "type" TYPE "NotificationType_new" USING ("type"::text::"NotificationType_new");
ALTER TYPE "NotificationType" RENAME TO "NotificationType_old";
ALTER TYPE "NotificationType_new" RENAME TO "NotificationType";
DROP TYPE "NotificationType_old";
COMMIT;
