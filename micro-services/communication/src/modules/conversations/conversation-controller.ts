import type { Request, Response } from "express";
import type { ChatActor } from "../../chat-access-policy.js";
import { isValidId } from "../../chat-access-policy.js";
import { getUnreadConversationCount, listConversationMessages, listConversations, markConversationRead } from "./conversation-service.js";

function parseConversationId(id: string) {
    const number = Number(id);
    return /^[0-9]+$/.test(id) && Number.isSafeInteger(number) && number > 0 ? number : undefined;
}

export async function getConversations(_req: Request, res: Response<unknown, { actor: ChatActor }>) {
    const conversations = await listConversations(res.locals.actor);
    res.status(200).json({ conversations });
}

export async function getConversationMessages(req: Request<{ id: string }>, res: Response<unknown, { actor: ChatActor }>) {
    const conversationId = parseConversationId(req.params.id);
    if (conversationId === undefined) {
        res.status(400).json({ error: "Invalid conversation ID" });
        return;
    }

    const messages = await listConversationMessages(res.locals.actor, conversationId);
    if (messages === null) {
        res.status(404).json({ error: "Conversation not found" });
        return;
    }

    res.status(200).json({ messages });
}

export async function getUnreadCount(_req: Request, res: Response<unknown, { actor: ChatActor }>) {
    res.status(200).json({ unreadConversations: await getUnreadConversationCount(res.locals.actor) });
}

export async function patchConversationRead(req: Request<{ id: string }>, res: Response<unknown, { actor: ChatActor }>) {
    const conversationId = parseConversationId(req.params.id);
    if (conversationId === undefined) {
        res.status(400).json({ error: "Invalid conversation ID" });
        return;
    }
    const body = req.body as { lastReadMessageId?: unknown } | undefined;
    if (!body || typeof body !== "object" || !Object.hasOwn(body, "lastReadMessageId") ||
        Object.keys(body).length !== 1 || !isValidId(body.lastReadMessageId)) {
        res.status(400).json({ error: "Invalid lastReadMessageId" });
        return;
    }
    const result = await markConversationRead(res.locals.actor, conversationId, body.lastReadMessageId);
    if (typeof result === "number") {
        res.status(200).json({ lastReadMessageId: result });
        return;
    }
    res.status(404).json({ error: result === "conversation-not-found" ? "Conversation not found" : "Message not found" });
}
