import type { NotificationListItem } from "./notification-repository.js";

export interface CreatedNotification extends NotificationListItem {
    userId: string;
}

export type NotificationsCreatedListener = (notifications: CreatedNotification[]) => void;

const listeners = new Set<NotificationsCreatedListener>();

export function onNotificationsCreated(listener: NotificationsCreatedListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function emitNotificationsCreated(notifications: CreatedNotification[]): void {
    if (notifications.length === 0) return;

    for (const listener of listeners) {
        try {
            listener(notifications);
        } catch (error) {
            console.error("[notification-service] notifications-created listener failed:", error);
        }
    }
}
