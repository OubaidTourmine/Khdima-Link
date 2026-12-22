import { once } from "node:events";
import { createServer, type Server } from "node:http";

import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

import { errorHandler } from "../src/middleware/error-handler.js";
import { createNotificationRouter } from "../src/modules/notifications/notification-routes.js";
import { ROLE_NOTIFICATION_TYPES } from "../src/modules/notifications/notification-types.js";

const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const itemId = "11111111-1111-4111-8111-111111111111";
const item = {
    id: itemId,
    type: "NEW_MESSAGE" as const,
    title: "New Message",
    body: "Rae sent you a message.",
    data: { conversationId: "conversation-1", messageId: "message-1" },
    readAt: null,
    createdAt: new Date("2026-03-04T05:06:07.000Z"),
};

let server: Server;
let baseUrl: string;
const originalAuthMode = process.env.NOTIFICATION_AUTH_MODE;

beforeAll(async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const app = express();
    app.use("/notifications/candidate", createNotificationRouter("CANDIDATE"));
    app.use("/notifications/recruiter", createNotificationRouter("RECRUITER"));
    app.use(errorHandler);
    server = createServer(app);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected TCP address");
    baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
    vi.restoreAllMocks();
});

beforeEach(() => {
    process.env.NOTIFICATION_AUTH_MODE = "gateway";
    vi.resetAllMocks();
    repository.listUserNotifications.mockResolvedValue([]);
    repository.findUserNotificationCursor.mockResolvedValue(true);
    repository.countUserUnreadNotifications.mockResolvedValue(0);
    repository.markAllAsRead.mockResolvedValue(0);
    repository.markOneAsRead.mockResolvedValue(0);
    repository.findOwned.mockResolvedValue(null);
});

afterEach(() => {
    if (originalAuthMode === undefined) delete process.env.NOTIFICATION_AUTH_MODE;
    else process.env.NOTIFICATION_AUTH_MODE = originalAuthMode;
});

async function request(path: string, role?: string, method = "GET"): Promise<Response> {
    return fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            "x-user-id": userA,
            ...(role === undefined ? {} : { "x-user-role": role }),
        },
    });
}

describe("role separated notification routes", () => {
    it.each([
        ["candidate", "/notifications/candidate/", undefined],
        ["candidate", "/notifications/candidate/", "ADMIN"],
        ["candidate", "/notifications/candidate/", "RECRUITER"],
        ["recruiter", "/notifications/recruiter/", undefined],
        ["recruiter", "/notifications/recruiter/", "ADMIN"],
        ["recruiter", "/notifications/recruiter/", "CANDIDATE"],
    ])("rejects %s route for role %s", async (_name, path, role) => {
        const response = await request(path, role);
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: "Forbidden" });
        expect(repository.listUserNotifications).not.toHaveBeenCalled();
    });

    it.each([
        ["CANDIDATE", "/notifications/candidate/", ROLE_NOTIFICATION_TYPES.CANDIDATE],
        ["RECRUITER", "/notifications/recruiter/", ROLE_NOTIFICATION_TYPES.RECRUITER],
    ])("allows the exact %s role and returns the list response", async (role, path, allowedTypes) => {
        const response = await request(path, role);
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ items: [], nextCursor: null });
        expect(repository.listUserNotifications).toHaveBeenCalledWith(userA, allowedTypes, {
            take: 21,
            unread: false,
        });
    });

    it.each([
        ["CANDIDATE", "/notifications/candidate/", ROLE_NOTIFICATION_TYPES.CANDIDATE],
        ["RECRUITER", "/notifications/recruiter/", ROLE_NOTIFICATION_TYPES.RECRUITER],
    ])("applies %s role types, user scope, unread filter, and cursor to pagination", async (role, path, allowedTypes) => {
        repository.listUserNotifications.mockResolvedValue([item, { ...item, id: "22222222-2222-4222-8222-222222222222" }]);
        const response = await request(`${path}?limit=1&cursor=${itemId}&unread=true`, role);
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
            items: [{ ...item, createdAt: item.createdAt.toISOString() }],
            nextCursor: itemId,
        });
        expect(repository.findUserNotificationCursor).toHaveBeenCalledWith(
            userA,
            itemId,
            allowedTypes,
            true,
        );
        expect(repository.listUserNotifications).toHaveBeenCalledWith(
            userA,
            allowedTypes,
            { take: 2, cursor: itemId, unread: true },
        );
    });

    it("scopes unread count and read-all to the selected role types", async () => {
        const countResponse = await request("/notifications/recruiter/unread-count", "RECRUITER");
        expect(countResponse.status).toBe(200);
        expect(await countResponse.json()).toEqual({ count: 0 });
        expect(repository.countUserUnreadNotifications).toHaveBeenCalledWith(userA, ROLE_NOTIFICATION_TYPES.RECRUITER);

        repository.markAllAsRead.mockResolvedValue(2);
        const readAllResponse = await request("/notifications/recruiter/read-all", "RECRUITER", "POST");
        expect(readAllResponse.status).toBe(200);
        expect(await readAllResponse.json()).toEqual({ updated: 2 });
        expect(repository.markAllAsRead).toHaveBeenCalledWith(userA, ROLE_NOTIFICATION_TYPES.RECRUITER);
    });

    it("returns 404 when a notification is outside the route role's types", async () => {
        const response = await request(`/notifications/recruiter/${itemId}/read`, "RECRUITER", "PATCH");
        expect(response.status).toBe(404);
        expect(await response.json()).toEqual({ error: "Notification not found" });
        expect(repository.markOneAsRead).toHaveBeenCalledWith(userA, itemId, ROLE_NOTIFICATION_TYPES.RECRUITER);
        expect(repository.findOwned).toHaveBeenCalledWith(userA, itemId, ROLE_NOTIFICATION_TYPES.RECRUITER);
    });
});
