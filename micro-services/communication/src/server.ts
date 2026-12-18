import { createServer } from "node:http";
import process from "node:process";
import app from "./app.js";
import { attachChatSocket } from "./chat-socket.js";

const port = Number(process.env.PORT ?? 3003);
const host = process.env.HOST ?? "127.0.0.1";
if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be a valid TCP port");
}

const httpServer = createServer(app);
attachChatSocket(httpServer);

httpServer.listen(port, host, () => {
    console.log(`Communication listening on ${host}:${port}`);
});
