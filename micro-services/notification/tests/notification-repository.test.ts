import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
    notification: {
        findMany: vi.fn(),
        findFirst: vi.fn(),
        updateMany: vi.fn(),
        count: vi.fn(),
    },
}));

vi.mock("../src/lib/prisma.js", () => ({ prisma: prismaMock }));

import type { Prisma } from "../src/generated/prisma/client.js";
import type { NotificationType } from "../src/generated/prisma/enums.js";
import {
    countUserUnreadNotifications,
    findOwned,
    findUserNotificationCursor,
    listUserNotifications,
    markAllAsRead,
    markOneAsRead,
} from "../src/modules/notifications/notification-repository.js";
import { ROLE_NOTIFICATION_TYPES } from "../src/modules/notifications/notification-types.js";

const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const candidateId = "11111111-1111-4111-8111-111111111111";
const recruiterId = "22222222-2222-4222-8222-222222222222";
const messageId = "33333333-3333-4333-8333-333333333333";

interface SeedRow {
    id: string;
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    data: Record<string, string>;
    readAt: Date | null;
    createdAt: Date;
    sourceEventId: string;
}

let seededRows: SeedRow[];

function matches(row: SeedRow, where: Prisma.NotificationWhereInput): boolean {
    if (typeof where.userId === "string" && row.userId !== where.userId) return false;
    if (typeof where.id === "string" && row.id !== where.id) return false;
    if (where.readAt === null && row.readAt !== null) return false;
    const typeFilter = where.type as unknown as { in?: NotificationType[] } | undefined;
    if (typeFilter?.in && !typeFilter.in.includes(row.type)) return false;
    return true;
}

beforeEach(() => {
    vi.resetAllMocks();
    seededRows = [
        { id: candidateId, userId: userA, type: "INTERVIEW_UPDATED", title: "Interview Updated", body: "Updated", data: {}, readAt: null, createdAt: new Date("2026-01-01T00:00:00Z"), sourceEventId: "event-candidate" },
        { id: recruiterId, userId: userA, type: "NEW_APPLICATION", title: "New Application", body: "Applied", data: {}, readAt: null, createdAt: new Date("2026-01-02T00:00:00Z"), sourceEventId: "event-recruiter" },
        { id: messageId, userId: userA, type: "NEW_MESSAGE", title: "New Message", body: "Message", data: {}, readAt: null, createdAt: new Date("2026-01-03T00:00:00Z"), sourceEventId: "event-message" },
        { ...seededRowsPlaceholder(userB), id: "44444444-4444-4444-8444-444444444444" },
    ];

    prismaMock.notification.findMany.mockImplementation(async (...args: unknown[]) => {
        const query = args[0] as Prisma.NotificationFindManyArgs;
        return seededRows.filter((row) => matches(row, query.where ?? {})) as never[];
    });
    prismaMock.notification.findFirst.mockImplementation(async (...args: unknown[]) => {
        const query = args[0] as Prisma.NotificationFindFirstArgs;
        return seededRows.find((row) => matches(row, query.where ?? {})) ?? null;
    });
    prismaMock.notification.count.mockImplementation(async (...args: unknown[]) => {
        const query = args[0] as Prisma.NotificationCountArgs;
        return seededRows.filter((row) => matches(row, query.where ?? {})).length;
    });
    prismaMock.notification.updateMany.mockImplementation(async (...args: unknown[]) => {
        const query = args[0] as Prisma.NotificationUpdateManyArgs;
        const matchesRows = seededRows.filter((row) => matches(row, query.where ?? {}));
        if (query.data.readAt instanceof Date) {
            for (const row of matchesRows) row.readAt = query.data.readAt;
        }
        return { count: matchesRows.length };
    });
});

function seededRowsPlaceholder(userId: string): SeedRow {
    return {
        id: "55555555-5555-4555-8555-555555555555",
        userId,
        type: "NEW_APPLICATION",
        title: "Other user's row",
        body: "Private",
        data: {},
        readAt: null,
        createdAt: new Date("2026-01-04T00:00:00Z"),
        sourceEventId: "event-other-user",
    };
}

describe("notification repository role filters", () => {
    it("excludes candidate-only rows from recruiter lists and recruiter-only rows from candidate lists", async () => {
        const recruiterRows = await listUserNotifications(userA, ROLE_NOTIFICATION_TYPES.RECRUITER, { take: 20, unread: false });
        expect(recruiterRows.map((row) => row.id)).toEqual([recruiterId, messageId]);

        const candidateRows = await listUserNotifications(userA, ROLE_NOTIFICATION_TYPES.CANDIDATE, { take: 20, unread: false });
        expect(candidateRows.map((row) => row.id)).toEqual([candidateId, messageId]);
        expect(prismaMock.notification.findMany.mock.calls[0]?.[0]).toMatchObject({
            where: { userId: userA, type: { in: [...ROLE_NOTIFICATION_TYPES.RECRUITER] } },
        });
        expect(prismaMock.notification.findMany.mock.calls[1]?.[0]).toMatchObject({
            where: { userId: userA, type: { in: [...ROLE_NOTIFICATION_TYPES.CANDIDATE] } },
        });
    });

    it("validates cursor ownership against both user and allowed type", async () => {
        await expect(findUserNotificationCursor(userA, recruiterId, ROLE_NOTIFICATION_TYPES.CANDIDATE, false)).resolves.toBe(false);
        await expect(findUserNotificationCursor(userB, recruiterId, ROLE_NOTIFICATION_TYPES.RECRUITER, false)).resolves.toBe(false);
        expect(prismaMock.notification.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: recruiterId, userId: userB, type: { in: [...ROLE_NOTIFICATION_TYPES.RECRUITER] } },
        }));
    });

    it("counts unread rows and marks all only for the user's allowed role types", async () => {
        await expect(countUserUnreadNotifications(userA, ROLE_NOTIFICATION_TYPES.RECRUITER)).resolves.toBe(2);
        await expect(markAllAsRead(userA, ROLE_NOTIFICATION_TYPES.CANDIDATE)).resolves.toBe(2);
        expect(seededRows.find((row) => row.id === candidateId)?.readAt).toBeInstanceOf(Date);
        expect(seededRows.find((row) => row.id === messageId)?.readAt).toBeInstanceOf(Date);
        expect(seededRows.find((row) => row.id === recruiterId)?.readAt).toBeNull();
        expect(seededRows.find((row) => row.userId === userB)?.readAt).toBeNull();
        expect(prismaMock.notification.count).toHaveBeenCalledWith(expect.objectContaining({
            where: { userId: userA, type: { in: [...ROLE_NOTIFICATION_TYPES.RECRUITER] }, readAt: null, superseded: false },
        }));
    });

    it("does not mark or return a row outside the user and role type scope", async () => {
        await expect(markOneAsRead(userA, candidateId, ROLE_NOTIFICATION_TYPES.RECRUITER)).resolves.toBe(0);
        await expect(findOwned(userA, candidateId, ROLE_NOTIFICATION_TYPES.RECRUITER)).resolves.toBeNull();
        const otherUserRowId = "44444444-4444-4444-8444-444444444444";
        await expect(markOneAsRead(userA, otherUserRowId, ROLE_NOTIFICATION_TYPES.RECRUITER)).resolves.toBe(0);
        await expect(findOwned(userA, otherUserRowId, ROLE_NOTIFICATION_TYPES.RECRUITER)).resolves.toBeNull();
        expect(seededRows.find((row) => row.id === candidateId)?.readAt).toBeNull();
        expect(seededRows.find((row) => row.id === otherUserRowId)?.readAt).toBeNull();
        expect(prismaMock.notification.updateMany).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: candidateId, userId: userA, type: { in: [...ROLE_NOTIFICATION_TYPES.RECRUITER] }, readAt: null },
        }));
        expect(prismaMock.notification.findFirst).toHaveBeenCalledWith(expect.objectContaining({
            where: { id: candidateId, userId: userA, type: { in: [...ROLE_NOTIFICATION_TYPES.RECRUITER] } },
        }));
    });
});
