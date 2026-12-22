import { isIdentityUserId } from "../../lib/identity-user-id.js";
import { MembershipError } from "../memberships/membership-error.js";

export function parseInvitationEmail(value: unknown) {
    if (!value || typeof value !== "object" || Object.keys(value).length !== 1 || !Object.hasOwn(value, "email")) {
        throw new MembershipError(400, "Invitation request must include only email");
    }
    const { email } = value as { email: unknown };
    const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(normalized)) {
        throw new MembershipError(400, "Invalid recruiter email");
    }
    return normalized;
}

export function parseInvitationId(value: unknown) {
    if (!isIdentityUserId(value)) throw new MembershipError(400, "Invalid invitation ID");
    return value.toLowerCase();
}

export function parsePendingFilter(status: unknown) {
    if (status === undefined) return false;
    if (status === "PENDING") return true;
    throw new MembershipError(400, "Invitation status filter must be PENDING");
}
