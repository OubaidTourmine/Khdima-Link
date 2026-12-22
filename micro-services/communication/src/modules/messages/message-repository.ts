import { prisma } from "../../lib/prisma.js";
import type { ParticipantId } from "../../chat-access-policy.js";
import type { Message, Prisma } from "../../generated/prisma/client.js";

type CreateMessageData = {
    conversationId: number;
    senderId: ParticipantId;
    text: string;
};

export const chatMessageSelect = { id: true, senderId: true, senderUserId: true, text: true, createdAt: true } as const;
export const newestMessageFirst = [{ createdAt: "desc" }, { id: "desc" }] satisfies Prisma.MessageOrderByWithRelationInput[];

export async function lockConversation(tx: Prisma.TransactionClient, conversationId: number) {
    await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} FOR NO KEY UPDATE`;
}

export function presentMessage({ id, senderId, senderUserId, text, createdAt }: Pick<Message, keyof typeof chatMessageSelect>) {
    const sender = senderUserId ?? senderId;
    if (sender === null) return { id, senderId: "deleted", text, createdAt };
    return { id, senderId: sender, text, createdAt };
}

export async function createMessage({ conversationId, senderId, text }: CreateMessageData) {
    const sender = typeof senderId === "number" ? { senderId } : { senderUserId: senderId };
    const message = await prisma.$transaction(async tx => {
        // Set the message order after acquiring the lock. A waiting send may have started an earlier transaction.
        await lockConversation(tx, conversationId);
        const latest = await tx.message.findFirst({
            where: { conversationId },
            orderBy: newestMessageFirst,
            select: { createdAt: true },
        });
        const createdAt = new Date(Math.max(Date.now(), latest?.createdAt.getTime() ?? 0));
        return tx.message.create({
            data: { conversationId, ...sender, text, createdAt },
            select: chatMessageSelect,
        });
    }, { isolationLevel: "ReadCommitted" });
    return presentMessage(message);
}

export async function findLatestMessagesByConversationId(conversationId: number) {
    const messages = await prisma.message.findMany({
        where: { conversationId },
        orderBy: newestMessageFirst,
        take: 50,
        select: chatMessageSelect,
    });

    return messages.reverse().map(presentMessage);
}
