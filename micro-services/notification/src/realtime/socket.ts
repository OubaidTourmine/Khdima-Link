import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";

import { getEnv } from "../config/env.js";
import { initializeJwtVerifier, verifyAccessToken } from "../lib/jwt.js";
import { onNotificationsCreated } from "../modules/notifications/notification-events.js";

let io: Server | null = null;
let unsubscribeNotifications: (() => void) | null = null;

export function initSocketServer(httpServer: HttpServer): Server {
    if (io) return io;

    initializeJwtVerifier();
    const env = getEnv();
    io = new Server(httpServer, { cors: { origin: env.CORS_ORIGIN } });

    io.use((socket, next) => {
        const token = getHandshakeToken(socket);
        if (!token) {
            next(new Error("Unauthorized"));
            return;
        }

        void verifyAccessToken(token)
            .then(({ userId }) => {
                socket.data.userId = userId;
                next();
            })
            .catch(() => next(new Error("Unauthorized")));
    });

    io.on("connection", (socket) => {
        const userId = socket.data.userId as string;
        void Promise.resolve(socket.join(`user:${userId}`)).then(() => {
            console.log(`[notification-service] socket connected user=${userId} socket=${socket.id}`);
        }).catch((error: unknown) => {
            console.error("[notification-service] socket room join failed:", errorMessage(error));
            socket.disconnect(true);
        });

        socket.on("disconnect", () => {
            console.log(`[notification-service] socket disconnected user=${userId} socket=${socket.id}`);
        });
        const timer = setInterval(() => {
            void verifyAccessToken(getHandshakeToken(socket) ?? "").catch(() => socket.disconnect(true));
        }, 5000);
        timer.unref();
        socket.once("disconnect", () => clearInterval(timer));
    });

    unsubscribeNotifications = onNotificationsCreated((notifications) => {
        const server = io;
        if (!server) return;
        for (const notification of notifications) {
            const sockets = server.sockets.adapter.rooms.get(`user:${notification.userId}`);
            for (const socketId of sockets ?? []) {
                const socket = server.sockets.sockets.get(socketId);
                if (!socket) continue;
                void verifyAccessToken(getHandshakeToken(socket) ?? "").then(() => {
                    socket.emit("notification:new", {
                        id: notification.id,
                        type: notification.type,
                        title: notification.title,
                        body: notification.body,
                        data: notification.data,
                        readAt: notification.readAt,
                        createdAt: notification.createdAt,
                    });
                }, () => socket.disconnect(true));
            }
        }
    });

    return io;
}

export async function closeSocketServer(): Promise<void> {
    unsubscribeNotifications?.();
    unsubscribeNotifications = null;

    const currentIo = io;
    io = null;
    if (!currentIo) return;

    await new Promise<void>((resolve) => {
        currentIo.close(() => resolve());
    });
}

function getHandshakeToken(socket: Socket): string | null {
    const authToken: unknown = socket.handshake.auth?.token;
    if (typeof authToken === "string") {
        return authToken.length > 0 ? authToken : null;
    }

    const authorization = socket.handshake.headers.authorization;
    if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) {
        return null;
    }
    const token = authorization.slice("Bearer ".length);
    return token.length > 0 ? token : null;
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}
