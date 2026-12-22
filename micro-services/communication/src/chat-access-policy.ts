export type ApplicationStatus =
    | "SUBMITTED"
    | "UNDER_REVIEW"
    | "SHORTLISTED"
    | "INTERVIEW"
    | "ACCEPTED"
    | "REJECTED";

export type ApplicationChatContext = {
    applicationId: number;
    candidateId: ParticipantId;
    recruiterId: ParticipantId | null;
    status: ApplicationStatus;
    jobId?: number;
};

export type ParticipantId = number | string;
type ChatRole = "CANDIDATE" | "RECRUITER";
export type ChatActor =
    | { userId: number; role: ChatRole }
    | { userId: string; role: ChatRole; expiresAt: number };
export type ChatAction = "READ" | "SEND";

export function isValidId(id: unknown): id is number {
    return typeof id === "number" && Number.isInteger(id) && id > 0 && id <= 2_147_483_647;
}

const identityUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isIdentityUserId(id: unknown): id is string {
    return typeof id === "string" && identityUuid.test(id);
}

function isParticipantId(id: unknown): id is ParticipantId {
    return isValidId(id) || isIdentityUserId(id);
}

/**
 * Pass only the authenticated actor and a server-resolved application snapshot.
 * READ applies to an existing conversation that the caller has already loaded.
 */
export function canAccessChat(
    actor: ChatActor | null | undefined,
    application: ApplicationChatContext | null | undefined,
    action: ChatAction,
): boolean {
    if (!actor || !application || (action !== "READ" && action !== "SEND")) {
        return false;
    }

    const { applicationId, candidateId, recruiterId, status } = application;
    if (
        !isParticipantId(actor.userId) ||
        (typeof actor.userId === "string" &&
            (!("expiresAt" in actor) || !Number.isSafeInteger(actor.expiresAt) || actor.expiresAt <= Date.now() / 1000)) ||
        !isValidId(applicationId) ||
        !isParticipantId(candidateId) ||
        (recruiterId !== null && (!isParticipantId(recruiterId) || typeof recruiterId !== typeof candidateId)) ||
        candidateId === recruiterId
    ) {
        return false;
    }

    const isParticipant =
        (actor.role === "CANDIDATE" && actor.userId === candidateId) ||
        (actor.role === "RECRUITER" && actor.userId === recruiterId);
    if (!isParticipant) return false;
    if (action === "SEND" && recruiterId === null) return false;

    switch (status) {
        case "SHORTLISTED":
        case "INTERVIEW":
        case "ACCEPTED":
            return true;
        case "REJECTED":
            return action === "READ";
        case "SUBMITTED":
        case "UNDER_REVIEW":
        default:
            return false;
    }
}
