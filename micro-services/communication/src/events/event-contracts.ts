import { randomUUID } from "node:crypto";

export const EVENT_EXCHANGE = "hireflow.events" as const;
export const MESSAGE_SENT_ROUTING_KEY = "message.sent" as const;
export const MESSAGE_SENT_EVENT_TYPE = "MessageSent" as const;

export interface MessageSentPayload {
    messageId: string;
    conversationId: string;
    senderUserId: string;
    senderName: string;
    recipientUserIds: string[];
    senderRole: "CANDIDATE" | "RECRUITER";
    senderCompanyName?: string;
}

export interface MessageSentEvent {
    eventId: string;
    type: typeof MESSAGE_SENT_EVENT_TYPE;
    version: 1;
    occurredAt: string;
    payload: MessageSentPayload;
}

export function buildMessageSentEvent(payload: MessageSentPayload): MessageSentEvent {
    return {
        eventId: randomUUID(),
        type: MESSAGE_SENT_EVENT_TYPE,
        version: 1,
        occurredAt: new Date().toISOString(),
        payload,
    };
}
