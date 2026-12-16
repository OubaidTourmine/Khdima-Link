import { findRecruiterMembership } from "../memberships/membership-repository.js";
import { HttpError } from "../../utils/http-error.js";

export async function resolveRecruiterJobCompanyId(identityUserId: string): Promise<number> {
    const membership = await findRecruiterMembership(identityUserId);
    if (!membership || (membership.role !== "OWNER" && membership.role !== "RECRUITER")) {
        throw new HttpError(403, "Forbidden");
    }
    return membership.companyId;
}
