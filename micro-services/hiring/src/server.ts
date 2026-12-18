
import "dotenv/config";
import { closeEventPublisher } from "./events/rabbitmq-publisher.js";
import app from "./app.js";

const port = Number(process.env.PORT ?? 3002);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be a valid TCP port");
}

const server = app.listen(port, () => {
    console.log(`Hiring listening on port ${port}`);
});

let shutdownStarted = false;
function shutdown(): void {
    if (shutdownStarted) return;
    shutdownStarted = true;
    server.close(() => {
        void closeEventPublisher().catch((error: unknown) => {
            console.error("Failed to close RabbitMQ publisher:", error);
        });
    });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
