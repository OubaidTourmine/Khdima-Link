import { MembershipError } from "../modules/memberships/membership-error.js";

export async function verifyActiveRecruiter(userId: string) {
    const baseUrl = process.env.IDENTITY_SERVICE_URL?.trim();
    const credential = process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN?.trim();
    if (!baseUrl || !credential) {
        throw new MembershipError(503, "Identity recruiter lookup unavailable");
    }

    let response: Response;
    try {
        response = await fetch(new URL(`/internal/recruiters/${userId}`, baseUrl), {
            headers: { Authorization: `Bearer ${credential}` },
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(2_000),
        });
    } catch {
        throw new MembershipError(503, "Identity recruiter lookup unavailable");
    }

    await response.body?.cancel();
    if (response.status === 204) return;
    if (response.status === 404) throw new MembershipError(404, "Recruiter not found");
    throw new MembershipError(503, "Identity recruiter lookup unavailable");
}
