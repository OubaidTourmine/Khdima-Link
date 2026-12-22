import { HttpError } from "../../middleware/errorHandler";
import { findActiveRecruiter, findActiveRecruiterByEmail, findTeamMemberProfiles } from "./recruiter.repository";

export function getTeamMemberProfiles(userIds: string[]) {
    return findTeamMemberProfiles([...new Set(userIds.map(id => id.toLowerCase()))]);
}

export async function requireActiveRecruiterByEmail(email: string) {
    const recruiter = await findActiveRecruiterByEmail(email);
    if (!recruiter) throw new HttpError(404, "Recruiter not found");
    return recruiter;
}

export async function requireActiveRecruiter(userId: string) {
    if (!await findActiveRecruiter(userId)) throw new HttpError(404, "Recruiter not found");
}
