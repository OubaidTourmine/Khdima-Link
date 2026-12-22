import { isIdentityUserId, isValidId } from "../chat-access-policy.js";
import type { ApplicationChatContext, ApplicationStatus } from "../chat-access-policy.js";
import { asRecord, fetchInternalBatch } from "./internal-batch.js";

export class ChatAuthorizationUnavailable extends Error {}

function isApplicationStatus(status: unknown): status is ApplicationStatus {
    return status === "SUBMITTED" || status === "UNDER_REVIEW" || status === "SHORTLISTED" ||
        status === "INTERVIEW" || status === "ACCEPTED" || status === "REJECTED";
}

function parseChatContext(value: unknown): ApplicationChatContext | undefined {
    const data = asRecord(value);
    if (!data) return undefined;
    const { applicationId, candidateId, recruiterId, candidateUserId, recruiterUserId, status, jobId } = data;
    if (!isValidId(applicationId) || !isApplicationStatus(status)) return undefined;
    const job = isValidId(jobId) ? { jobId } : {};

    if (candidateUserId === undefined && recruiterUserId === undefined && isValidId(candidateId) &&
        (recruiterId === null || isValidId(recruiterId))) {
        return { applicationId, candidateId, recruiterId, status, ...job };
    }
    if (candidateId === undefined && recruiterId === undefined && isIdentityUserId(candidateUserId) &&
        (recruiterUserId === null || isIdentityUserId(recruiterUserId))) {
        return {
            applicationId,
            candidateId: candidateUserId.toLowerCase(),
            recruiterId: recruiterUserId?.toLowerCase() ?? null,
            status,
            ...job,
        };
    }
    return undefined;
}

export function findApplicationChatContexts(applicationIds: number[]) {
    return fetchInternalBatch(
        process.env.HIRING_SERVICE_URL, process.env.HIRING_INTERNAL_TOKEN,
        "/internal/applications/chat-contexts", "applicationIds", "contexts", applicationIds,
        value => {
            const context = parseChatContext(value);
            const jobId = asRecord(value)?.jobId;
            return context && isValidId(jobId) ? { ...context, id: context.applicationId, jobId } : undefined;
        },
    );
}

// null is a known missing or unsupported application, undefined is an unavailable lookup.
export async function lookupApplicationChatContext(applicationId: number): Promise<ApplicationChatContext | null | undefined> {
    const baseUrl = process.env.HIRING_SERVICE_URL?.trim();
    const token = process.env.HIRING_INTERNAL_TOKEN?.trim();
    if (!baseUrl || !token || !isValidId(applicationId)) return undefined;

    try {
        const response = await fetch(new URL(`/internal/applications/${applicationId}/chat-context`, baseUrl), {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(2_000),
        });
        if (!response.ok) {
            await response.body?.cancel();
            return response.status === 404 || response.status === 501 ? null : undefined;
        }

        const context = parseChatContext(await response.json());
        return context?.applicationId === applicationId ? context : undefined;
    } catch {
        return undefined;
    }
}

export async function findApplicationChatContext(applicationId: number) {
    return (await lookupApplicationChatContext(applicationId)) ?? undefined;
}
