import { createServer, type Server } from "node:http";

import app from "./app.js";
import { loadEnv } from "./config/env.js";
import { startConsumer, stopConsumer } from "./events/consumer.js";
import { initializeJwtVerifier } from "./lib/jwt.js";
import { prisma } from "./lib/prisma.js";
import { closeSocketServer, initSocketServer } from "./realtime/socket.js";

async function start(): Promise<void> {
    let env;
    try {
        env = loadEnv();
    } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown startup error";
        console.error(`[notification-service] startup failed: ${message}`);
        process.exitCode = 1;
        return;
    }

    initializeJwtVerifier();
    const httpServer: Server = createServer(app);
    initSocketServer(httpServer);
    startConsumer(env.RABBITMQ_URL);

    httpServer.listen(env.PORT, () => {
        console.log(`notification-service listening on port ${env.PORT}`);
    });

    let shuttingDown = false;
    const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`[notification-service] received ${signal}; shutting down`);

        await closeSocketServer().catch((error: unknown) => {
            console.error("[notification-service] Socket.IO shutdown failed:", error);
            process.exitCode = 1;
        });

        if (httpServer.listening) {
            await new Promise<void>((resolve) => {
                httpServer.close((closeError) => {
                    if (closeError) {
                        console.error("[notification-service] HTTP server shutdown failed:", closeError);
                        process.exitCode = 1;
                    }
                    resolve();
                });
            });
        }

        await stopConsumer().catch((error: unknown) => {
            console.error("[notification-service] RabbitMQ shutdown failed:", error);
            process.exitCode = 1;
        });

        await prisma.$disconnect().catch((error: unknown) => {
            console.error("[notification-service] Prisma disconnect failed:", error);
            process.exitCode = 1;
        });
    };

    process.on("SIGTERM", () => void shutdown("SIGTERM"));
    process.on("SIGINT", () => void shutdown("SIGINT"));
}

void start().catch(async (error: unknown) => {
    console.error("[notification-service] startup failed:", error);
    await closeSocketServer().catch((shutdownError: unknown) => {
        console.error("[notification-service] Socket.IO shutdown failed:", shutdownError);
    });
    await stopConsumer().catch((shutdownError: unknown) => {
        console.error("[notification-service] RabbitMQ shutdown failed:", shutdownError);
    });
    await prisma.$disconnect().catch((disconnectError: unknown) => {
        console.error("[notification-service] Prisma disconnect failed:", disconnectError);
    });
    process.exitCode = 1;
});
