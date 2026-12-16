import process from "node:process";
import { createInterface } from "node:readline";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { ChatClientEvents, ChatServerEvents } from "./chat-socket.js";

const serverUrl = process.env.SERVER_URL ?? "http://127.0.0.1:3003";
const credential = process.env.MOCK_CREDENTIAL;
const token = process.env.IDENTITY_ACCESS_TOKEN;
const applicationId = Number(process.env.DEMO_APPLICATION_ID ?? 2);
const demoMessage = process.env.DEMO_MESSAGE;

if (!token && !credential) {
    throw new Error("Set IDENTITY_ACCESS_TOKEN, or set MOCK_CREDENTIAL for legacy development chat");
}
if (!Number.isSafeInteger(applicationId) || applicationId <= 0) {
    throw new Error("DEMO_APPLICATION_ID must be a positive integer");
}

const socket: Socket<ChatServerEvents, ChatClientEvents> = io(serverUrl, { auth: token ? { token } : { credential } });
const input = createInterface({ input: process.stdin });
let joined = false;

function sendMessage(text: string) {
    socket.timeout(5_000).emit("chat:send", { applicationId, text }, (error, acknowledgment) => {
        if (error) {
            console.error("Send acknowledgment timed out");
        } else if (!acknowledgment.ok) {
            console.error(`Send rejected: ${acknowledgment.error}`);
        }
    });
}

socket.on("connect", () => {
    socket.timeout(5_000).emit("conversation:join", { applicationId }, (error, acknowledgment) => {
        if (error) {
            console.error("Join acknowledgment timed out");
            return;
        }
        if (!acknowledgment.ok) {
            console.error(`Join rejected: ${acknowledgment.error}`);
            return;
        }

        joined = true;
        console.log(`Joined application ${applicationId}. Type a message and press Enter to send.`);
        if (demoMessage !== undefined) {
            sendMessage(demoMessage);
        }
    });
});

socket.on("connect_error", (error) => console.error(`Connection failed: ${error.message}`));
socket.on("disconnect", () => {
    joined = false;
});
socket.on("chat:message", ({ applicationId, senderId, text }) => {
    console.log(`[Application ${applicationId}] User ${senderId}: ${text}`);
});

input.on("line", (text) => {
    if (!joined) {
        console.error("Wait until the conversation is joined before sending");
        return;
    }
    sendMessage(text);
});
