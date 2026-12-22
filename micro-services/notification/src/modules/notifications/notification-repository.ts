import type { Notification } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import type { BuiltNotification } from "../../events/contracts.js";
import type { NotificationType } from "../../generated/prisma/enums.js";

export type NotificationListItem = Pick<
    Notification,
    "id" | "type" | "title" | "body" | "data" | "readAt" | "createdAt"
>;

export async function createNotification(entry: BuiltNotification): Promise<Notification | null> {
    return prisma.$transaction(async (tx) => {
        const subjects = [...new Set([entry.userId, entry.sourceUserId].filter((id): id is string => !!id))].sort();
        // IDs in the existing broker contracts need not be UUIDs.
        for (const id of subjects) {
            await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${id}, 717))`;
        }
        const erased = await tx.$queryRaw<{ userId: string }[]>`
            SELECT "userId" FROM "ErasedAccount" WHERE "userId"::text = ANY(${subjects}::text[])
        `;
        if (erased.some(account => account.userId === entry.userId)) return null;
        if (erased.length) {
            const { candidateUserId: _candidate, ...data } = entry.data;
            const { sourceUserId: _source, ...rest } = entry;
            entry = { ...rest, data, body: "This update involved a deleted account." };
        }
        const conversationId = entry.data?.conversationId;
        if (entry.type !== "NEW_MESSAGE" || typeof conversationId !== "string") {
            return tx.notification.create({ data: entry });
        }
        // Serialize simultaneous messages, even if this chat has no notification yet.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${entry.userId}), hashtext(${conversationId}))`;
        await tx.notification.updateMany({
            where: {
                userId: entry.userId,
                type: "NEW_MESSAGE",
                superseded: false,
                data: { path: ["conversationId"], equals: conversationId },
            },
            data: { superseded: true },
        });
        // A duplicate sourceEventId rolls back the whole transaction.
        return tx.notification.create({ data: { ...entry, createdAt: new Date() } });
    });
}

export async function markOneAsRead(
    userId: string,
    id: string,
    allowedTypes: readonly NotificationType[],
): Promise<number> {
    const result = await prisma.notification.updateMany({
        where: { id, userId, type: { in: [...allowedTypes] }, readAt: null },
        data: { readAt: new Date() },
    });
    return result.count;
}

export async function findOwned(
    userId: string,
    id: string,
    allowedTypes: readonly NotificationType[],
): Promise<NotificationListItem | null> {
    return prisma.notification.findFirst({
        where: { id, userId, type: { in: [...allowedTypes] } },
        select: {
            id: true,
            type: true,
            title: true,
            body: true,
            data: true,
            readAt: true,
            createdAt: true,
        },
    });
}

export async function clearUserNotifications(userId: string, allowedTypes: readonly NotificationType[]): Promise<number> {
    // Keep source event IDs so redelivered events cannot recreate cleared alerts.
    const result = await prisma.notification.updateMany({
        where: { userId, type: { in: [...allowedTypes] }, superseded: false },
        data: { superseded: true },
    });
    return result.count;
}

export async function markAllAsRead(userId: string, allowedTypes: readonly NotificationType[]): Promise<number> {
    const result = await prisma.notification.updateMany({
        where: { userId, type: { in: [...allowedTypes] }, readAt: null, superseded: false },
        data: { readAt: new Date() },
    });
    return result.count;
}

export async function findUserNotificationCursor(
    userId: string,
    cursor: string,
    allowedTypes: readonly NotificationType[],
    unread: boolean,
): Promise<boolean> {
    const notification = await prisma.notification.findFirst({
        where: {
            id: cursor,
            userId,
            type: { in: [...allowedTypes] },
            ...(unread ? { readAt: null } : {}),
        },
        select: { id: true },
    });
    return notification !== null;
}

export async function listUserNotifications(
    userId: string,
    allowedTypes: readonly NotificationType[],
    options: { take: number; cursor?: string; unread: boolean },
): Promise<NotificationListItem[]> {
    return prisma.notification.findMany({
        where: {
            userId,
            superseded: false,
            type: { in: [...allowedTypes] },
            ...(options.unread ? { readAt: null } : {}),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: options.take,
        ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}),
        select: {
            id: true,
            type: true,
            title: true,
            body: true,
            data: true,
            readAt: true,
            createdAt: true,
        },
    });
}

export async function countUserUnreadNotifications(
    userId: string,
    allowedTypes: readonly NotificationType[],
): Promise<number> {
    return prisma.notification.count({
        where: { userId, type: { in: [...allowedTypes] }, readAt: null, superseded: false },
    });
}