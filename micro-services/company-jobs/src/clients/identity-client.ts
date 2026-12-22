import { isIdentityUserId } from "../lib/identity-user-id.js";
import { MembershipError } from "../modules/memberships/membership-error.js";

function lookupUnavailable() {
    return new MembershipError(503, "Identity recruiter lookup unavailable");
}

async function recruiterLookup(path: string, body?: { email: string } | { userIds: string[] }) {
    const baseUrl = process.env.IDENTITY_SERVICE_URL?.trim();
    const credential = process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN?.trim();
    if (!baseUrl || !credential) {
        throw lookupUnavailable();
    }

    try {
        return await fetch(new URL(`/internal/recruiters/${path}`, baseUrl), {
            headers: {
                Authorization: `Bearer ${credential}`,
                ...(path === "lookup" ? { "X-Invitation-Lookup": "1" } : {}),
                ...(body === undefined ? {} : { "Content-Type": "application/json" }),
            },
            ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(2_000),
        });
    } catch {
        throw lookupUnavailable();
    }
}

export async function verifyActiveRecruiter(userId: string) {
    const response = await recruiterLookup(userId);
    await response.body?.cancel();
    if (response.status === 204) return;
    if (response.status === 404) throw new MembershipError(404, "Recruiter not found");
    throw lookupUnavailable();
}

export async function resolveActiveRecruiterByEmail(email: string, requireVerified = false) {
    const response = await recruiterLookup("lookup", { email });
    if (response.status === 200) {
        const result = await response.json().catch(() => null);
        if (isIdentityUserId(result?.id)) {
            if (requireVerified && result.emailVerified !== true) return null;
            return result.id.toLowerCase();
        }
        throw lookupUnavailable();
    }
    await response.body?.cancel();
    if (response.status === 404) return null;
    if (response.status === 409) throw new MembershipError(409, "Invitation could not be created");
    if (response.status === 400) throw new MembershipError(400, "Invalid recruiter email");
    throw lookupUnavailable();
}

type TeamMemberProfile = { firstName: string; lastName: string; email: string };

export async function lookupTeamMemberProfiles(userIds: string[]) {
    const profiles = new Map<string, TeamMemberProfile>();
    const batchSize = 1000;
    for (let offset = 0; offset < userIds.length; offset += batchSize) {
        const batch = userIds.slice(offset, offset + batchSize);
        const requestedIds = new Set(batch);
        const response = await recruiterLookup("team-members", { userIds: batch });
        if (response.status !== 200) {
            await response.body?.cancel().catch(() => {});
            throw lookupUnavailable();
        }
        const result = await response.json().catch(() => null);
        if (!Array.isArray(result?.users) || result.users.length > batch.length) throw lookupUnavailable();
        for (const user of result.users) {
            if (!isIdentityUserId(user?.id) || !requestedIds.has(user.id.toLowerCase()) ||
                typeof user.firstName !== "string" || typeof user.lastName !== "string" || typeof user.email !== "string" ||
                profiles.has(user.id.toLowerCase())) {
                throw lookupUnavailable();
            }
            profiles.set(user.id.toLowerCase(), { firstName: user.firstName, lastName: user.lastName, email: user.email });
        }
    }
    return profiles;
}
