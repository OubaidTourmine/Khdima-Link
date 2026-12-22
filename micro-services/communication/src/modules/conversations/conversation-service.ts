import { canAccessChat } from "../../chat-access-policy.js";
import type { ChatActor, ApplicationChatContext } from "../../chat-access-policy.js";
import {
    ChatAuthorizationUnavailable, findApplicationChatContexts, lookupApplicationChatContext,
} from "../../clients/hiring-client.js";
import { findDisplayNames, findJobSummaries } from "../../clients/conversation-metadata.js";
import type { Conversation } from "../../generated/prisma/client.js";
import { findLatestMessagesByConversationId, presentMessage } from "../messages/message-repository.js";
import {
    advanceReadCursor,
    countUnreadConversations,
    createConversation,
    findConversationByApplicationId,
    findConversationById,
    findConversationsByParticipant,
    findMessageSummaries,
} from "./conversation-repository.js";

type StoredParticipants = Pick<Conversation, "candidateId" | "recruiterId" | "candidateUserId" | "recruiterUserId">;
type Participants = Pick<ApplicationChatContext, "candidateId" | "recruiterId">;

function conversationParticipants(conversation: StoredParticipants) {
    return {
        candidateId: conversation.candidateUserId ?? conversation.candidateId,
        recruiterId: conversation.recruiterUserId ?? conversation.recruiterId,
    };
}

export function hasMatchingParticipants(conversation: StoredParticipants, application: Participants) {
    const { candidateId, recruiterId } = conversationParticipants(conversation);
    return candidateId === application.candidateId &&
        (application.recruiterId === null || recruiterId === application.recruiterId);
}

function isStoredParticipant(actor: ChatActor, conversation: StoredParticipants) {
    const { candidateId, recruiterId } = conversationParticipants(conversation);
    return actor.userId === (actor.role === "CANDIDATE" ? candidateId : recruiterId);
}

function canReadConversation(actor: ChatActor, conversation: StoredParticipants, application: ApplicationChatContext) {
    return canAccessChat(actor, application, "READ") &&
        hasMatchingParticipants(conversation, application);
}

export async function getConversation(application: ApplicationChatContext, createFor?: ChatActor) {
    let conversation = await findConversationByApplicationId(application.applicationId);

    const { applicationId, candidateId, recruiterId } = application;
    if (!conversation && application.status !== "REJECTED" && recruiterId !== null && createFor && canAccessChat(createFor, application, "SEND")) {
        conversation = await createConversation({ applicationId, candidateId, recruiterId });
    }

    if (!conversation || !hasMatchingParticipants(conversation, application)) {
        return null;
    }

    return conversation;
}

async function findReadableConversations(actor: ChatActor) {
    const stored = await findConversationsByParticipant(actor.userId);
    const conversations = stored.filter(conversation => isStoredParticipant(actor, conversation));
    const contexts = await findApplicationChatContexts(conversations.map(conversation => conversation.applicationId));
    if (!contexts) throw new ChatAuthorizationUnavailable();
    return conversations.flatMap(conversation => {
        const application = contexts.get(conversation.applicationId);
        return application && canReadConversation(actor, conversation, application) ? [{ conversation, application }] : [];
    });
}

export async function listConversations(actor: ChatActor) {
    const readable = await findReadableConversations(actor);
    if (readable.length === 0) return [];
    const conversationIds = readable.map(({ conversation }) => conversation.id);
    const otherParticipantIds = readable.map(({ application }) =>
        actor.role === "CANDIDATE" ? application.recruiterId : application.candidateId);
    const [messages, names, jobs] = await Promise.all([
        findMessageSummaries(actor, conversationIds),
        findDisplayNames(otherParticipantIds.filter(id => typeof id === "string")),
        findJobSummaries(readable.map(({ application }) => application.jobId)),
    ]);
    const messagesById = new Map(messages.map(summary => [summary.conversationId, summary]));

    return readable.map(({ conversation, application }, index) => {
        const otherId = otherParticipantIds[index];
        const profile = typeof otherId === "string" ? names?.get(otherId) : undefined;
        const summary = jobs?.get(application.jobId);
        const messageSummary = messagesById.get(conversation.id);
        const message = messageSummary?.latestMessage;
        return {
            id: conversation.id,
            applicationId: conversation.applicationId,
            canSend: canAccessChat(actor, application, "SEND"),
            ...conversationParticipants(conversation),
            recruiterId: application.recruiterId,
            otherParticipant: { firstName: profile?.firstName ?? null, lastName: profile?.lastName ?? null },
            company: summary?.company ?? null,
            job: { id: application.jobId, title: summary?.title ?? null },
            latestMessage: message ? presentMessage({ ...message, createdAt: new Date(message.createdAt) }) : null,
            unreadCount: messageSummary?.unreadCount ?? 0,
        };
    });
}

export async function getUnreadConversationCount(actor: ChatActor) {
    const readable = await findReadableConversations(actor);
    return readable.length
        ? countUnreadConversations(actor, readable.map(({ conversation }) => conversation.id))
        : 0;
}

export async function markConversationRead(actor: ChatActor, conversationId: number, messageId: number) {
    const conversation = await findConversationById(conversationId);
    if (!conversation || !isStoredParticipant(actor, conversation)) return "conversation-not-found";
    const application = await lookupApplicationChatContext(conversation.applicationId);
    if (application === undefined) throw new ChatAuthorizationUnavailable();
    if (!application || !canReadConversation(actor, conversation, application)) return "conversation-not-found";
    return (await advanceReadCursor(conversationId, actor.role, messageId)) ?? "message-not-found";
}

export async function listConversationMessages(actor: ChatActor, conversationId: number) {
    const conversation = await findConversationById(conversationId);
    if (!conversation || !isStoredParticipant(actor, conversation)) return null;
    const application = await lookupApplicationChatContext(conversation.applicationId);
    if (!application || !canReadConversation(actor, conversation, application)) return null;

    return findLatestMessagesByConversationId(conversation.id);
}
