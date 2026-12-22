import { isIdentityUserId } from "../chat-access-policy.js";
import type { ApplicationChatContext, ChatActor } from "../chat-access-policy.js";
import { findApplicationChatContexts } from "../clients/hiring-client.js";
import { findDisplayNames, findJobSummaries } from "../clients/conversation-metadata.js";
import { buildMessageSentEvent, MESSAGE_SENT_ROUTING_KEY } from "./event-contracts.js";
import { publishDomainEvent } from "./rabbitmq-publisher.js";

interface MessageName {
    id: string;
    firstName: string;
    lastName: string;
}

interface JobSummary {
    id: number;
    company: { name: string };
}

export interface MessageSentDependencies {
    findApplicationChatContexts: (applicationIds: number[]) => Promise<Map<number, { jobId: number }> | undefined>;
    findDisplayNames: (userIds: string[]) => Promise<Map<string, MessageName> | undefined>;
    findJobSummaries: (jobIds: number[]) => Promise<Map<number, JobSummary> | undefined>;
    publishDomainEvent: (routingKey: string, event: unknown) => Promise<void>;
}

const defaultDependencies: MessageSentDependencies = {
    findApplicationChatContexts,
    findDisplayNames,
    findJobSummaries,
    publishDomainEvent,
};

export async function publishMessageSent(
    applicationId: number,
    application: ApplicationChatContext,
    actor: ChatActor,
    message: { id: number },
    dependencies: MessageSentDependencies = defaultDependencies,
): Promise<void> {
    const senderUserId = actor.userId;
    const recipient = actor.role === "CANDIDATE" ? application.recruiterId : application.candidateId;
    if (!isIdentityUserId(senderUserId) || !isIdentityUserId(recipient)) {
        console.warn("Skipping message.sent because a participant has no Identity UUID", { applicationId, messageId: message.id });
        return;
    }

    const normalizedSenderId = senderUserId.toLowerCase();
    const normalizedRecipientId = recipient.toLowerCase();
    if (normalizedSenderId === normalizedRecipientId) {
        console.warn("Skipping message.sent because sender and recipient are the same", { applicationId, messageId: message.id });
        return;
    }

    const displayNamesPromise = dependencies.findDisplayNames([normalizedSenderId]).catch(() => undefined);
    const contextPromise = actor.role === "RECRUITER" && application.jobId === undefined
        ? dependencies.findApplicationChatContexts([applicationId]).catch(() => undefined)
        : Promise.resolve(undefined);
    const [displayNames, contexts] = await Promise.all([displayNamesPromise, contextPromise]);

    const profile = displayNames?.get(normalizedSenderId);
    const resolvedName = profile ? `${profile.firstName.trim()} ${profile.lastName.trim()}`.trim() : "";
    const senderName = resolvedName || (actor.role === "CANDIDATE" ? "A candidate" : "A recruiter");

    let jobId = application.jobId;
    if (jobId === undefined) jobId = contexts?.get(applicationId)?.jobId;
    let senderCompanyName: string | undefined;
    if (actor.role === "RECRUITER" && jobId !== undefined) {
        const jobs = await dependencies.findJobSummaries([jobId]).catch(() => undefined);
        senderCompanyName = jobs?.get(jobId)?.company.name || undefined;
    }

    const event = buildMessageSentEvent({
        messageId: String(message.id),
        conversationId: String(applicationId),
        senderUserId: normalizedSenderId,
        senderName,
        recipientUserIds: [normalizedRecipientId],
        senderRole: actor.role,
        ...(actor.role === "RECRUITER" && senderCompanyName ? { senderCompanyName } : {}),
    });
    await dependencies.publishDomainEvent(MESSAGE_SENT_ROUTING_KEY, event);
}


export function publishMessageSentAfterAck(
    applicationId: number,
    application: ApplicationChatContext,
    actor: ChatActor,
    message: { id: number },
    dependencies: MessageSentDependencies = defaultDependencies,
): void {
    void publishMessageSent(applicationId, application, actor, message, dependencies).catch((error) => {
        console.error("Failed to prepare Communication message.sent event:", error);
    });
}
