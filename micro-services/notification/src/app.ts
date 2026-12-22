import { eraseAccount } from "./lib/account-erasure.js";
import express from "express";

import { errorHandler } from "./middleware/error-handler.js";
import { requestLogger } from "./middleware/request-logger.js";
import { metricsRegistry } from "./lib/metrics.js";
import { prisma } from "./lib/prisma.js";
import { isRabbitConnected } from "./events/consumer.js";
import { createNotificationRouter } from "./modules/notifications/notification-routes.js";

const app = express();

app.use(requestLogger);
app.use(express.json());

app.delete("/internal/account-erasure/:userId", eraseAccount);

app.get("/health", async (_req, res) => {
    const rabbitConnected = isRabbitConnected();
    try {
        await prisma.$queryRaw`SELECT 1`;
        res.status(200).json({
            status: rabbitConnected ? "ok" : "degraded",
            db: "connected",
            rabbitmq: rabbitConnected ? "connected" : "disconnected",
        });
    } catch (error) {
        console.error("[notification-service] health database check failed:", error);
        res.status(503).json({
            status: "error",
            db: "disconnected",
            rabbitmq: rabbitConnected ? "connected" : "disconnected",
        });
    }
});

app.get("/metrics", async (_req, res, next) => {
    try {
        res.setHeader("Content-Type", metricsRegistry.contentType);
        res.end(await metricsRegistry.metrics());
    } catch (error) {
        next(error);
    }
});

app.use("/notifications/candidate", createNotificationRouter("CANDIDATE"));
app.use("/notifications/recruiter", createNotificationRouter("RECRUITER"));

app.use(errorHandler);

export default app;
