import { Router } from "express";

import { requireUser } from "../../middleware/require-user.js";
import { requireRole, type NotificationRole } from "../../middleware/require-role.js";
import { AppError } from "../../utils/app-error.js";
import { clearAll, listForUser, markAllAsRead, markAsRead, unreadCount } from "./notification-service.js";
import { ROLE_NOTIFICATION_TYPES } from "./notification-types.js";

export function createNotificationRouter(role: NotificationRole) {
    const router = Router();
    const allowedTypes = ROLE_NOTIFICATION_TYPES[role];

    router.use(requireUser, requireRole(role));

    router.get("/unread-count", async (_req, res) => {
        const userId = res.locals.userId as string;
        const count = await unreadCount(userId, allowedTypes);
        res.status(200).json({ count });
    });

    router.post("/clear", async (_req, res) => {
        const userId = res.locals.userId as string;
        res.status(200).json(await clearAll(userId, allowedTypes));
    });

    router.post("/read-all", async (_req, res) => {
        const userId = res.locals.userId as string;
        const result = await markAllAsRead(userId, allowedTypes);
        res.status(200).json(result);
    });

    router.get("/", async (req, res) => {
        const userId = res.locals.userId as string;
        const limit = parseLimit(req.query.limit);
        const cursor = parseCursor(req.query.cursor);
        const unread = parseUnread(req.query.unread);

        const result = await listForUser(userId, allowedTypes, {
            limit,
            ...(cursor === undefined ? {} : { cursor }),
            unread,
        });

        res.status(200).json(result);
    });

    router.patch("/:id/read", async (req, res) => {
        const userId = res.locals.userId as string;
        const notification = await markAsRead(userId, req.params.id, allowedTypes);
        res.status(200).json(notification);
    });

    return router;
}

export function parseLimit(value: unknown): number {
    if (value === undefined) return 20;
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
        throw new AppError("limit must be an integer between 1 and 50", 400);
    }

    const limit = Number(value);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
        throw new AppError("limit must be an integer between 1 and 50", 400);
    }
    return limit;
}

export function parseCursor(value: unknown): string | undefined {
    if (value === undefined) return undefined;
    if (typeof value !== "string") {
        throw new AppError("cursor must be a notification id", 400);
    }
    return value;
}

export function parseUnread(value: unknown): boolean {
    if (value === undefined) return false;
    if (value === "true") return true;
    throw new AppError("unread must be true when provided", 400);
}