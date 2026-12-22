
import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";

import { canAccessChat, isValidId } from "./chat-access-policy.js";
import type { ChatActor, ParticipantId } from "./chat-access-policy.js";
import { findApplicationChatContext } from "./clients/hiring-client.js";
import { authenticateChatActor } from "./middleware/chat-auth.js";
import { getConversation, hasMatchingParticipants } from "./modules/conversations/conversation-service.js";
import { saveMessage } from "./modules/messages/message-service.js";
import { publishMessageSentAfterAck } from "./events/message-sent.js";

type ErrorResult = { ok: false; error: string; readOnly?: boolean };
type MessageReceipt = { id: number; createdAt: string };
type JoinAck = (result: { ok: true } | ErrorResult) => void;
type SendAck = (result: ({ ok: true } & MessageReceipt) | ErrorResult) => void;

export interface ChatClientEvents {
    "conversation:join": (data: unknown, ack: JoinAck) => void;
    "chat:send": (data: unknown, ack: SendAck) => void;
}

export interface ChatServerEvents {
    "chat:permissions-changed": () => void;
    "chat:message": (message: MessageReceipt & {
        applicationId: number;
        senderId: ParticipantId;
        text: string;
    }) => void;
}

function getApplicationId(data: unknown): number | null {
    if (!data || typeof data !== "object" || !("applicationId" in data))
        return null;

    const id = data.applicationId;

    if (!isValidId(id))
        return null;

    return id;
}

export function attachChatSocket(
    httpServer: HttpServer,
    dispatchMessageSent: typeof publishMessageSentAfterAck = publishMessageSentAfterAck,
) {
    const io = new Server<
        ChatClientEvents,
        ChatServerEvents,
        {},
        { actor: ChatActor }
    >(httpServer);

    // 1. Authenticate the user
    io.use((socket, next) => {
        const { token, credential } = socket.handshake.auth;
        void authenticateChatActor(token === undefined ? credential : token).then(actor => {
            if (!actor) return next(new Error("Authentication failed"));
            socket.data.actor = actor;
            next();
        }, () => next(new Error("Authentication failed")));
    });

    io.on("connection", (socket) => {
        const actor = socket.data.actor;
        const credential = socket.handshake.auth.token ?? socket.handshake.auth.credential;
        const verifySocket = async () => {
            const current = await authenticateChatActor(credential);
            return current?.userId === actor.userId && current.role === actor.role;
        };
        const timer = setInterval(() => {
            void verifySocket().then(valid => { if (!valid) socket.disconnect(true); });
        }, 5000);
        timer.unref();
        socket.once("disconnect", () => clearInterval(timer));

        socket.use((_packet, next) => {
            void verifySocket().then(valid => {
                if (valid) next();
                else socket.disconnect(true);
            });
        });

        // 2. Join an authorized conversation
        socket.on("conversation:join", async (data, ack) => {
            if (typeof ack !== "function") return;

            const applicationId = getApplicationId(data);

            if (applicationId === null)
                return ack({ ok: false, error: "Invalid application ID" });

            const application = await findApplicationChatContext(applicationId);

            if (!application || !canAccessChat(actor, application, "READ")) {
                await socket.leave(`conversation:${applicationId}`);
                return ack({ ok: false, error: "Chat access denied" });
            }

            try {
                const conversation = await getConversation(application, actor);
                if (!conversation)
                    return ack({ ok: false, error: "Conversation not found" });

                await socket.join(`conversation:${applicationId}`);
                ack({ ok: true });
            } catch {
                ack({ ok: false, error: "Could not join conversation" });
            }
        });

        // 3. Send a message
        socket.on("chat:send", async (data, ack) => {
            if (typeof ack !== "function") return;

            const applicationId = getApplicationId(data);

            if (applicationId === null)
                return ack({ ok: false, error: "Invalid application ID" });

            const text = data && typeof data === "object" && "text" in data
                ? data.text
                : undefined;

            if (typeof text !== "string" || !text.trim() || Array.from(text).length > 2000)
                return ack({ ok: false, error: "Invalid message" });

            const application = await findApplicationChatContext(applicationId);
            const room = `conversation:${applicationId}`;

            if (!application || !canAccessChat(actor, application, "READ")) {
                await socket.leave(room);
                return ack({ ok: false, error: "Chat access denied" });
            }

            if (!canAccessChat(actor, application, "SEND")) {
                if (application.status === "REJECTED")
                    return ack({ ok: false, error: "Conversation is read-only", readOnly: true });
                return ack({ ok: false, error: "Chat access denied" });
            }

            if (!socket.rooms.has(room))
                return ack({ ok: false, error: "Join conversation first" });

            let saved;
            try {
                saved = await saveMessage(application, actor, text);
            } catch {
                return ack({ ok: false, error: "Could not save message" });
            }

            if (!saved)
                return ack({ ok: false, error: "Conversation not found" });

            const { conversation, message } = saved;
            const receipt = { id: message.id, createdAt: message.createdAt.toISOString() };
            const recipients = await io.in(room).fetchSockets();
            const current = await findApplicationChatContext(applicationId);
            if (current && hasMatchingParticipants(conversation, current) && canAccessChat(actor, current, "SEND")) {
                const event = { ...receipt, applicationId, senderId: message.senderId, text: message.text };
                for (const recipient of recipients) {
                    const auth = recipient.handshake.auth;
                    if (recipient.rooms.has(room) && canAccessChat(recipient.data.actor, current, "READ") &&
                        await authenticateChatActor(auth.token ?? auth.credential)) {
                        recipient.emit("chat:message", event);
                    }
                }
            }

            ack({ ok: true, ...receipt });
            if (current && hasMatchingParticipants(conversation, current) && canAccessChat(actor, current, "SEND")) {
                dispatchMessageSent(applicationId, current, actor, message);
            }
        });
    });

    return io;
}
