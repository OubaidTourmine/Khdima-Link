import type { CompanyRole } from "../../generated/prisma/enums.js";
import { isIdentityUserId } from "../../lib/identity-user-id.js";
import { MembershipError } from "./membership-error.js";

export function parseCompanyId(value: unknown): number {
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
        throw new MembershipError(400, "Invalid company ID");
    }
    const id = Number(value);
    if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) {
        throw new MembershipError(400, "Invalid company ID");
    }
    return id;
}

export function parseIdentityUserId(value: unknown): string {
    if (!isIdentityUserId(value)) throw new MembershipError(400, "Invalid Identity user ID");
    return value.toLowerCase();
}

export function parseCompanyRole(value: unknown): CompanyRole {
    if (value !== "OWNER" && value !== "RECRUITER") throw new MembershipError(400, "Invalid company role");
    return value;
}

export function parseMembershipPrecondition(tag: string | undefined) {
    if (tag !== undefined && !/^"[A-Za-z0-9_-]{43}"$/.test(tag)) {
        throw new MembershipError(400, "Invalid membership precondition");
    }
    return tag;
}
