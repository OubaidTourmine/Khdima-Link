import type { Notification } from "../../generated/prisma/client.js";
import type { BuiltNotification } from "../../events/contracts.js";
import type { NotificationType } from "../../generated/prisma/enums.js";
import { AppError } from "../../utils/app-error.js";
import { isUuid } from "../../utils/uuid.js";
import {
    clearUserNotifications,
    countUserUnreadNotifications,
    createNotification,
    findOwned,
    findUserNotificationCursor,
    listUserNotifications,
    markAllAsRead as markAllNotificationsAsRead,
    markOneAsRead,
    type NotificationListItem,
} from "./notification-repository.js";

export async function createFromEntries(
    entries: BuiltNotification[],
): Promise<{ created: Notification[]; duplicates: number }> {
    const created: Notification[] = [];
    let duplicates = 0;

    for (const entry of entries) {
        try {
            const row = await createNotification(entry);
            if (row) created.push(row);
        } catch (error) {
            if (isUniqueConstraintError(error)) {
                duplicates += 1;
                continue;
            }
            throw error;
        }
    }

    return { created, duplicates };
}

function isUniqueConstraintError(error: unknown): boolean {
    return typeof error === "object"
        && error !== null
        && "code" in error
        && error.code === "P2002";
}

export async function listForUser(
    userId: string,
    allowedTypes: readonly NotificationType[],
    options: { limit: number; cursor?: string; unread: boolean },
): Promise<{ items: NotificationListItem[]; nextCursor: string | null }> {
    if (options.cursor !== undefined) {
        if (!isUuid(options.cursor)) {
            throw new AppError("Invalid cursor", 400);
        }

        const cursorExists = await findUserNotificationCursor(userId, options.cursor, allowedTypes, options.unread);
        if (!cursorExists) {
            throw new AppError("Invalid cursor", 400);
        }
    }

    const rows = await listUserNotifications(userId, allowedTypes, {
        take: options.limit + 1,
        ...(options.cursor === undefined ? {} : { cursor: options.cursor }),
        unread: options.unread,
    });
    const hasNextPage = rows.length > options.limit;
    const items = hasNextPage ? rows.slice(0, options.limit) : rows;
    const nextCursor = hasNextPage ? items[items.length - 1]?.id ?? null : null;

    return { items, nextCursor };
}

export async function unreadCount(userId: string, allowedTypes: readonly NotificationType[]): Promise<number> {
    return countUserUnreadNotifications(userId, allowedTypes);
}

export async function markAsRead(
    userId: string,
    id: string,
    allowedTypes: readonly NotificationType[],
): Promise<NotificationListItem> {
    if (!isUuid(id)) {
        throw new AppError("Notification not found", 404);
    }

    const updated = await markOneAsRead(userId, id, allowedTypes);
    if (updated === 1) {
        const notification = await findOwned(userId, id, allowedTypes);
        if (!notification) {
            throw new AppError("Notification not found", 404);
        }
        return notification;
    }

    const existing = await findOwned(userId, id, allowedTypes);
    if (!existing) {
        throw new AppError("Notification not found", 404);
    }
    return existing;
}

export async function clearAll(userId: string, allowedTypes: readonly NotificationType[]) {
    return { cleared: await clearUserNotifications(userId, allowedTypes) };
}

export async function markAllAsRead(
    userId: string,
    allowedTypes: readonly NotificationType[],
): Promise<{ updated: number }> {
    return { updated: await markAllNotificationsAsRead(userId, allowedTypes) };
}