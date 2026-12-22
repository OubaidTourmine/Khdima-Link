import type { Notification } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import type { BuiltNotification } from "../../events/contracts.js";
import type { NotificationType } from "../../generated/prisma/enums.js";

export type NotificationListItem = Pick<
    Notification,
    "id" | "type" | "title" | "body" | "data" | "readAt" | "createdAt"
>;

export async function createNotification(entry: BuiltNotification): Promise<Notification> {
    return prisma.notification.create({
        data: {
            userId: entry.userId,
            type: entry.type,
            title: entry.title,
            body: entry.body,
            data: entry.data,
            sourceEventId: entry.sourceEventId,
        },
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

export async function markAllAsRead(userId: string, allowedTypes: readonly NotificationType[]): Promise<number> {
    const result = await prisma.notification.updateMany({
        where: { userId, type: { in: [...allowedTypes] }, readAt: null },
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
        where: { userId, type: { in: [...allowedTypes] }, readAt: null },
    });
}
