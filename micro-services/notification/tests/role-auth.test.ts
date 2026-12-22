import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { generateKeyPairSync } from "node:crypto";

import express from "express";
import { SignJWT } from "jose";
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

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const publicKeyB64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");
const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const originalAuthMode = process.env.NOTIFICATION_AUTH_MODE;
const previousEnv = {
    PORT: process.env.PORT,
    DATABASE_URL: process.env.DATABASE_URL,
    RABBITMQ_URL: process.env.RABBITMQ_URL,
    JWT_PUBLIC_KEY_B64: process.env.JWT_PUBLIC_KEY_B64,
};

process.env.PORT = "3004";
process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
process.env.RABBITMQ_URL = "amqp://localhost";
process.env.JWT_PUBLIC_KEY_B64 = publicKeyB64;

let server: Server;
let baseUrl: string;

beforeAll(async () => {
    const env = await import("../src/config/env.js");
    env.loadEnv();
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
    for (const [key, value] of Object.entries(previousEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
    if (originalAuthMode === undefined) delete process.env.NOTIFICATION_AUTH_MODE;
    else process.env.NOTIFICATION_AUTH_MODE = originalAuthMode;
    vi.restoreAllMocks();
});

beforeEach(() => {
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

async function token(role?: string): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ ...(role === undefined ? {} : { role }), jti: "role-test", iat: now })
        .setProtectedHeader({ alg: "EdDSA" })
        .setSubject(userId)
        .setIssuer("hireflow-identity")
        .setExpirationTime(now + 60)
        .sign(privateKey);
}

async function request(path: string, options: {
    mode: "bearer" | "gateway";
    authRole?: string;
    token?: string;
    userId?: string;
}): Promise<Response> {
    process.env.NOTIFICATION_AUTH_MODE = options.mode;
    const headers: Record<string, string> = {};
    if (options.token !== undefined) headers.authorization = `Bearer ${options.token}`;
    if (options.userId !== undefined) headers["x-user-id"] = options.userId;
    if (options.authRole !== undefined) headers["x-user-role"] = options.authRole;
    return fetch(`${baseUrl}${path}`, { headers });
}

describe("notification API auth modes and role guard", () => {
    it.each([
        ["CANDIDATE", "/notifications/candidate/", 200],
        ["CANDIDATE", "/notifications/recruiter/", 403],
        ["RECRUITER", "/notifications/recruiter/", 200],
        ["RECRUITER", "/notifications/candidate/", 403],
    ] as const)("uses verified bearer role %s for %s", async (role, path, status) => {
        const response = await request(path, { mode: "bearer", token: await token(role) });
        expect(response.status).toBe(status);
    });

    it("ignores a spoofed x-user-role header when bearer authentication is active", async () => {
        const response = await request("/notifications/recruiter/", {
            mode: "bearer", token: await token("CANDIDATE"), authRole: "RECRUITER",
        });
        expect(response.status).toBe(403);
    });

    it.each([undefined, "ADMIN"])("returns 403 for missing or unknown bearer role claim %s", async (role) => {
        const response = await request("/notifications/candidate/", { mode: "bearer", token: await token(role) });
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: "Forbidden" });
    });

    it.each([undefined, "malformed", "Bearer invalid.signature.value"])("returns 401 for missing or invalid bearer token %s", async (auth) => {
        process.env.NOTIFICATION_AUTH_MODE = "bearer";
        const headers: Record<string, string> = {};
        if (auth !== undefined) headers.authorization = auth.startsWith("Bearer ") ? auth : `Bearer ${auth}`;
        const response = await fetch(`${baseUrl}/notifications/candidate/`, { headers });
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ error: "Unauthorized" });
    });

    it("returns 401 for a token with a forged signature", async () => {
        const parts = (await token("CANDIDATE")).split(".");
        const signature = Buffer.from(parts[2]!, "base64url");
        signature[0] = signature[0]! ^ 1;
        const response = await request("/notifications/candidate/", {
            mode: "bearer",
            token: `${parts[0]}.${parts[1]}.${signature.toString("base64url")}`,
        });
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ error: "Unauthorized" });
    });

    it("keeps trusted gateway header authentication behavior", async () => {
        const allowed = await request("/notifications/candidate/", {
            mode: "gateway", userId, authRole: "CANDIDATE",
        });
        expect(allowed.status).toBe(200);

        for (const role of [undefined, "RECRUITER"] as const) {
            const forbidden = await request("/notifications/candidate/", { mode: "gateway", userId, authRole: role });
            expect(forbidden.status).toBe(403);
            expect(await forbidden.json()).toEqual({ error: "Forbidden" });
        }

        for (const invalidUserId of [undefined, "not-a-uuid"] as const) {
            const unauthorized = await request("/notifications/candidate/", {
                mode: "gateway", userId: invalidUserId, authRole: "CANDIDATE",
            });
            expect(unauthorized.status).toBe(401);
            expect(await unauthorized.json()).toEqual({ error: "Unauthorized" });
        }
    });
});
