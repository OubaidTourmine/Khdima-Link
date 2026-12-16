import { prisma } from "../../lib/prisma.js";
import { Prisma } from "../../generated/prisma/client.js";
import type { Message } from "../../generated/prisma/client.js";
import type { ChatActor, ParticipantId } from "../../chat-access-policy.js";
import { lockConversation } from "../messages/message-repository.js";

type CreateConversationData = {
    applicationId: number;
    candidateId: ParticipantId;
    recruiterId: ParticipantId;
};

export function findConversationById(id: number) {
    // A safe JavaScript integer can exceed PostgreSQL's Int range.
    if (id > 2_147_483_647) return null;

    return prisma.conversation.findUnique({ where: { id } });
}

export function findConversationByApplicationId(applicationId: number) {
    return prisma.conversation.findUnique({ where: { applicationId } });
}

export function findConversationsByParticipant(userId: ParticipantId) {
    const participants = typeof userId === "number"
        ? [{ candidateId: userId }, { recruiterId: userId }]
        : [{ candidateUserId: userId }, { recruiterUserId: userId }];
    return prisma.conversation.findMany({
        where: { OR: participants },
        orderBy: { id: "asc" },
        select: {
            id: true,
            applicationId: true,
            candidateId: true,
            recruiterId: true,
            candidateUserId: true,
            recruiterUserId: true,
        },
    });
}

function readCursor(role: ChatActor["role"]) {
    return role === "CANDIDATE"
        ? Prisma.sql`"candidateLastReadMessageId"`
        : Prisma.sql`"recruiterLastReadMessageId"`;
}

export async function advanceReadCursor(conversationId: number, role: ChatActor["role"], messageId: number) {
    const cursor = readCursor(role);
    return prisma.$transaction(async tx => {
        await lockConversation(tx, conversationId);
        const [row] = await tx.$queryRaw<{ currentId: number | null; advances: boolean }[]>`
            SELECT c.${cursor} AS "currentId",
                   (previous.id IS NULL OR (target."createdAt", target.id) > (previous."createdAt", previous.id)) AS advances
            FROM "Conversation" AS c
            JOIN "Message" AS target ON target."conversationId" = c.id AND target.id = ${messageId}
            LEFT JOIN "Message" AS previous ON previous.id = c.${cursor}
            WHERE c.id = ${conversationId}
        `;
        if (!row) return null;
        if (!row.advances) return row.currentId;
        await tx.$executeRaw`UPDATE "Conversation" SET ${cursor} = ${messageId} WHERE id = ${conversationId}`;
        return messageId;
    }, { isolationLevel: "ReadCommitted" });
}

function unreadMessages(actor: ChatActor) {
    const incoming = typeof actor.userId === "number"
        ? Prisma.sql`m."senderId" IS DISTINCT FROM ${actor.userId}::integer`
        : Prisma.sql`m."senderUserId" IS DISTINCT FROM ${actor.userId}::uuid`;
    return Prisma.sql`
        FROM "Message" AS m
        WHERE m."conversationId" = c.id
          AND (m."createdAt", m.id) > (COALESCE(cursor."createdAt", '-infinity'::timestamp), COALESCE(cursor.id, 0))
          AND ${incoming}
    `;
}

type LatestMessage = Pick<Message, "id" | "senderId" | "senderUserId" | "text" | "createdAt">;

export function findMessageSummaries(actor: ChatActor, conversationIds: number[]) {
    return prisma.$queryRaw<{
        conversationId: number;
        unreadCount: number;
        latestMessage: (Omit<LatestMessage, "createdAt"> & { createdAt: string }) | null;
    }[]>`
        SELECT c.id AS "conversationId", (SELECT COUNT(*)::integer ${unreadMessages(actor)}) AS "unreadCount",
               (SELECT row_to_json(latest) FROM (
                   SELECT id, "senderId", "senderUserId", text, "createdAt" AT TIME ZONE 'UTC' AS "createdAt"
                   FROM "Message" AS m
                   WHERE m."conversationId" = c.id
                   ORDER BY m."createdAt" DESC, m.id DESC
                   LIMIT 1
               ) AS latest) AS "latestMessage"
        FROM "Conversation" AS c
        LEFT JOIN "Message" AS cursor ON cursor.id = c.${readCursor(actor.role)}
        WHERE c.id = ANY(${conversationIds}::integer[])
    `;
}

export async function countUnreadConversations(actor: ChatActor, conversationIds: number[]) {
    const [row] = await prisma.$queryRaw<{ count: number }[]>`
        SELECT COUNT(*)::integer AS count
        FROM "Conversation" AS c
        LEFT JOIN "Message" AS cursor ON cursor.id = c.${readCursor(actor.role)}
        WHERE c.id = ANY(${conversationIds}::integer[])
          AND EXISTS (SELECT 1 ${unreadMessages(actor)})
    `;
    return row!.count;
}

export function createConversation({ applicationId, candidateId, recruiterId }: CreateConversationData) {
    const candidate = typeof candidateId === "number" ? { candidateId } : { candidateUserId: candidateId };
    const recruiter = typeof recruiterId === "number" ? { recruiterId } : { recruiterUserId: recruiterId };
    return prisma.conversation.upsert({
        where: { applicationId },
        create: { applicationId, ...candidate, ...recruiter },
        // Reuse the existing row if another join creates it first.
        update: { applicationId },
    });
}
