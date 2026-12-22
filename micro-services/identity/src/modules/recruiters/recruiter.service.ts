import { HttpError } from "../../middleware/errorHandler";
import { findActiveRecruiter, findInvitationAccount, findTeamMemberProfiles } from "./recruiter.repository";

export function getTeamMemberProfiles(userIds: string[]) {
    return findTeamMemberProfiles([...new Set(userIds.map(id => id.toLowerCase()))]);
}

export async function requireActiveRecruiterByEmail(email: string, invitation = false) {
    const recruiter = await findInvitationAccount(email);
    if (!recruiter) throw new HttpError(404, "Recruiter not found");
    if (recruiter.role !== "RECRUITER" || recruiter.status !== "ACTIVE") {
        if (invitation) throw new HttpError(409, "Invitation could not be created");
        throw new HttpError(404, "Recruiter not found");
    }
    return invitation ? { id: recruiter.id, emailVerified: !!recruiter.emailVerifiedAt } : { id: recruiter.id };
}

export async function requireActiveRecruiter(userId: string) {
    if (!await findActiveRecruiter(userId)) throw new HttpError(404, "Recruiter not found");
}
