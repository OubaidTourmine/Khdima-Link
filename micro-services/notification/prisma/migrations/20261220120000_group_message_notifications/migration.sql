ALTER TABLE "Notification" ADD COLUMN "superseded" BOOLEAN NOT NULL DEFAULT false;

-- Keep old events for deduplication, but show only the newest per recipient and chat.
WITH ranked AS (
    SELECT id, row_number() OVER (
        PARTITION BY "userId", data->>'conversationId'
        ORDER BY "createdAt" DESC, id DESC
    ) AS position
    FROM "Notification"
    WHERE type = 'NEW_MESSAGE' AND data->>'conversationId' IS NOT NULL
)
UPDATE "Notification" n SET "superseded" = true
FROM ranked WHERE n.id = ranked.id AND ranked.position > 1;
