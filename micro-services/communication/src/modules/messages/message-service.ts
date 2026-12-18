import { canAccessChat } from "../../chat-access-policy.js";
import type { ApplicationChatContext, ChatActor } from "../../chat-access-policy.js";
import { getConversation } from "../conversations/conversation-service.js";
import { createMessage } from "./message-repository.js";

export async function saveMessage(application: ApplicationChatContext, actor: ChatActor, text: string) {
    if (!canAccessChat(actor, application, "SEND")) return null;

    const conversation = await getConversation(application);
    if (!conversation) return null;

    const message = await createMessage({ conversationId: conversation.id, senderId: actor.userId, text });
    return { conversation, message };
}
