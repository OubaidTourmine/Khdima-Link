import { createServer } from "node:http";
import process from "node:process";
import app from "./app.js";
import { attachChatSocket } from "./chat-socket.js";
import { closeEventPublisher } from "./events/rabbitmq-publisher.js";

const port = Number(process.env.PORT ?? 3003);
const host = process.env.HOST ?? "127.0.0.1";
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be a valid TCP port");
}

const httpServer = createServer(app);
const io = attachChatSocket(httpServer);
app.set("chatSocket", io);

let shutdownPromise: Promise<void> | undefined;
function shutdown(signal: NodeJS.Signals) {
    if (shutdownPromise) return;
    console.log(`Communication received ${signal}; shutting down`);
    shutdownPromise = new Promise<void>((resolve) => {
        io.close(() => resolve());
    }).then(closeEventPublisher).catch((error) => {
        console.error("Communication shutdown failed:", error);
        process.exitCode = 1;
    });
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

httpServer.listen(port, host, () => {
    console.log(`Communication listening on ${host}:${port}`);
});
