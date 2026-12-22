import { beforeEach, describe, expect, it, vi } from "vitest";

const repository = vi.hoisted(() => ({
    createNotification: vi.fn(),
    findUserNotificationCursor: vi.fn(),
    listUserNotifications: vi.fn(),
    countUserUnreadNotifications: vi.fn(),
    markOneAsRead: vi.fn(),
    findOwned: vi.fn(),
    markAllAsRead: vi.fn(),
}));

vi.mock("../src/modules/notifications/notification-repository.js", () => repository);

import { markAllAsRead, markAsRead, createFromEntries, listForUser } from "../src/modules/notifications/notification-service.js";
import { parseLimit, parseUnread } from "../src/modules/notifications/notification-routes.js";
import { ROLE_NOTIFICATION_TYPES } from "../src/modules/notifications/notification-types.js";
import { AppError } from "../src/utils/app-error.js";

const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const idA = "11111111-1111-4111-8111-111111111111";
const idB = "22222222-2222-4222-8222-222222222222";
const now = new Date("2026-02-03T04:05:06.000Z");
const candidateTypes = ROLE_NOTIFICATION_TYPES.CANDIDATE;
const recruiterTypes = ROLE_NOTIFICATION_TYPES.RECRUITER;
const row = { id: idA, type: "NEW_APPLICATION", title: "New Application", body: "Ada applied for Engineer.", data: { applicationId: "app-1" }, readAt: null, createdAt: now };
const entry = { userId: userA, type: "NEW_APPLICATION" as const, title: "New Application", body: "Ada applied for Engineer.", data: { applicationId: "app-1" }, sourceEventId: idB };

function appError(action: () => unknown): AppError {
    try { action(); } catch (error) { expect(error).toBeInstanceOf(AppError); return error as AppError; }
    throw new Error("Expected AppError");
}

describe("notification service", () => {
    beforeEach(() => vi.resetAllMocks());

    it("creates rows and counts P2002 conflicts as duplicates", async () => {
        repository.createNotification.mockResolvedValueOnce(row).mockRejectedValueOnce({ code: "P2002" });
        const result = await createFromEntries([entry, entry]);
        expect(result).toEqual({ created: [row], duplicates: 1 });
        expect(repository.createNotification).toHaveBeenCalledTimes(2);
    });

    it.each([0, 51, "abc"]) ("rejects invalid limit %s with 400", (value) => {
        expect(appError(() => parseLimit(String(value))).statusCode).toBe(400);
    });

    it.each(["false", "1"]) ("rejects invalid unread value %s with 400", (value) => {
        expect(appError(() => parseUnread(value)).statusCode).toBe(400);
    });

    it("rejects malformed and unknown cursors with 400", async () => {
        expect(await listForUser(userA, candidateTypes, { limit: 20, cursor: "bad-id", unread: false }).catch((error: unknown) => (error as AppError).statusCode)).toBe(400);
        repository.findUserNotificationCursor.mockResolvedValue(false);
        await expect(listForUser(userA, candidateTypes, { limit: 20, cursor: idB, unread: false })).rejects.toMatchObject({ statusCode: 400 });
        expect(repository.findUserNotificationCursor).toHaveBeenCalledWith(userA, idB, candidateTypes, false);
    });

    it("returns sanitized list items and stable next cursor", async () => {
        repository.findUserNotificationCursor.mockResolvedValue(true);
        repository.listUserNotifications.mockResolvedValue([row, { ...row, id: idB }]);
        const result = await listForUser(userA, candidateTypes, { limit: 1, cursor: idB, unread: true });
        expect(result).toEqual({ items: [expect.objectContaining({ id: idA })], nextCursor: idA });
        expect(result.items[0]).not.toHaveProperty("userId");
        expect(result.items[0]).not.toHaveProperty("sourceEventId");
        expect(repository.listUserNotifications).toHaveBeenCalledWith(userA, candidateTypes, { take: 2, cursor: idB, unread: true });
    });

    it("marks unread rows and preserves the original read timestamp on repeats", async () => {
        const readRow = { ...row, readAt: now };
        repository.markOneAsRead.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
        repository.findOwned.mockResolvedValue(readRow);
        await expect(markAsRead(userA, idA, candidateTypes)).resolves.toEqual(readRow);
        await expect(markAsRead(userA, idA, candidateTypes)).resolves.toEqual(readRow);
        expect(repository.markOneAsRead).toHaveBeenCalledWith(userA, idA, candidateTypes);
        expect(repository.findOwned).toHaveBeenCalledWith(userA, idA, candidateTypes);
        expect(readRow.readAt).toBe(now);
    });

    it.each([
        [userB, idA],
        [userA, "33333333-3333-4333-8333-333333333333"],
        [userA, "not-a-uuid"],
    ])("returns 404 when user %s cannot mark %s", async (userId, id) => {
        repository.markOneAsRead.mockResolvedValue(0);
        repository.findOwned.mockResolvedValue(null);
        await expect(markAsRead(userId, id, candidateTypes)).rejects.toMatchObject({ statusCode: 404 });
    });

    it("marks all notifications for the specified user only", async () => {
        repository.markAllAsRead.mockImplementation(async (userId: string) => userId === userA ? 3 : 0);
        await expect(markAllAsRead(userA, recruiterTypes)).resolves.toEqual({ updated: 3 });
        expect(repository.markAllAsRead).toHaveBeenCalledWith(userA, recruiterTypes);
    });
});
