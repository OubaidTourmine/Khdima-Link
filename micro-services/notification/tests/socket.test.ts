import { once } from "node:events";
import { createServer } from "node:http";
import { generateKeyPairSync } from "node:crypto";

import { io as createSocketClient, type Socket } from "socket.io-client";
import { SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
process.env.PORT = "3004";
process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test";
process.env.RABBITMQ_URL = "amqp://localhost";
process.env.JWT_PUBLIC_KEY_B64 = publicKey.export({ format: "der", type: "spki" }).toString("base64");
process.env.CORS_ORIGIN = "*";

const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const clients: Socket[] = [];
let httpServer: ReturnType<typeof createServer> | null = null;
let socketServer: (typeof import("../src/realtime/socket.js")) | null = null;

beforeAll(async () => {
    const env = await import("../src/config/env.js");
    env.loadEnv();
    socketServer = await import("../src/realtime/socket.js");
});

afterEach(async () => {
    for (const client of clients.splice(0)) client.disconnect();
    if (socketServer) await socketServer.closeSocketServer();
    if (httpServer?.listening) {
        httpServer.close();
        await once(httpServer, "close");
    }
    httpServer = null;
});

async function token(subject: string, options: { issuer?: string; expiresAt?: number } = {}): Promise<string> {
    const nowSeconds = Math.floor(Date.now() / 1000);
    return new SignJWT({ role: "CANDIDATE", jti: "test-jti", iat: nowSeconds })
        .setProtectedHeader({ alg: "EdDSA" })
        .setSubject(subject)
        .setIssuer(options.issuer ?? "hireflow-identity")
        .setExpirationTime(options.expiresAt ?? nowSeconds + 60)
        .sign(privateKey);
}

async function connectClient(port: number, auth?: { token: string }): Promise<Socket> {
    const client = createSocketClient(`http://127.0.0.1:${port}`, {
        ...(auth === undefined ? {} : { auth }),
        transports: ["websocket"],
        reconnection: false,
        timeout: 1500,
    });
    clients.push(client);
    return client;
}

async function expectUnauthorized(port: number, auth?: { token: string }): Promise<void> {
    const client = await connectClient(port, auth);
    const error = await new Promise<Error>((resolve) => client.once("connect_error", resolve));
    expect(error.message).toBe("Unauthorized");
}

describe("EdDSA socket authentication and notification delivery", () => {
    it("verifies valid tokens and rejects expired, wrong-issuer, tampered, and non-UUID tokens", async () => {
        const jwt = await import("../src/lib/jwt.js");
        const valid = await token(userA);
        await expect(jwt.verifyAccessToken(valid)).resolves.toMatchObject({ userId: userA, role: "CANDIDATE" });
        await expect(jwt.verifyAccessToken(await token(userA, { expiresAt: Math.floor(Date.now() / 1000) - 10 }))).rejects.toThrow();
        await expect(jwt.verifyAccessToken(await token(userA, { issuer: "wrong-issuer" }))).rejects.toThrow();
        const tokenParts = valid.split(".");
        const signature = Buffer.from(tokenParts[2]!, "base64url");
        signature[0] = signature[0]! ^ 1;
        await expect(jwt.verifyAccessToken(`${tokenParts[0]}.${tokenParts[1]}.${signature.toString("base64url")}`)).rejects.toThrow();
        await expect(jwt.verifyAccessToken(await token("not-a-uuid"))).rejects.toThrow();
    });

    it("rejects unauthenticated clients and emits sanitized events only to the recipient room", async () => {
        httpServer = createServer();
        const ioServer = socketServer!.initSocketServer(httpServer);
        httpServer.listen(0, "127.0.0.1");
        await once(httpServer, "listening");
        const address = httpServer.address();
        if (!address || typeof address === "string") throw new Error("Expected TCP address");
        const port = address.port;

        await expectUnauthorized(port);
        await expectUnauthorized(port, { token: "malformed.token" });
        await expectUnauthorized(port, { token: await token(userA, { expiresAt: Math.floor(Date.now() / 1000) - 10 }) });

        const clientA = await connectClient(port, { token: await token(userA) });
        await new Promise<void>((resolve) => clientA.once("connect", resolve));
        const clientB = await connectClient(port, { token: await token(userB) });
        await new Promise<void>((resolve) => clientB.once("connect", resolve));
        const room = `user:${userA}`;
        await vi.waitFor(() => {
            const socketId = [...(ioServer.sockets.adapter.rooms.get(room) ?? [])][0];
            expect(socketId).toBe(clientA.id);
        });

        const received: unknown[] = [];
        const receivedByB: unknown[] = [];
        clientA.on("notification:new", (item: unknown) => received.push(item));
        clientB.on("notification:new", (item: unknown) => receivedByB.push(item));
        const socketModule = await import("../src/modules/notifications/notification-events.js");
        const publicNotification = {
            id: "33333333-3333-4333-8333-333333333333",
            type: "NEW_MESSAGE",
            title: "New Message",
            body: "Ada sent you a message.",
            data: { conversationId: "conversation-1" },
            readAt: null,
            createdAt: new Date("2026-01-02T03:04:05.000Z"),
        } as const;
        socketModule.emitNotificationsCreated([
            { ...publicNotification, userId: userA },
            { ...publicNotification, id: "44444444-4444-4444-8444-444444444444", userId: userB },
        ]);

        await vi.waitFor(() => expect(received).toHaveLength(1));
        await vi.waitFor(() => expect(receivedByB).toHaveLength(1));
        expect(received[0]).toEqual({ ...publicNotification, createdAt: publicNotification.createdAt.toISOString() });
        expect(receivedByB[0]).toMatchObject({ id: "44444444-4444-4444-8444-444444444444" });
        expect(received[0]).toMatchObject({
            id: publicNotification.id,
            type: publicNotification.type,
            title: publicNotification.title,
            body: publicNotification.body,
            data: publicNotification.data,
            createdAt: publicNotification.createdAt.toISOString(),
        });
        expect(Object.keys(received[0] as object).sort()).toEqual(["body", "createdAt", "data", "id", "readAt", "title", "type"]);
        expect(received[0]).not.toHaveProperty("userId");
        expect(received[0]).not.toHaveProperty("sourceEventId");
    });
});
