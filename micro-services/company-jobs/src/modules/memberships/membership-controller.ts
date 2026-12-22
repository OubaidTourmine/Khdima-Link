import type { Request, Response } from "express";

import type { RecruiterAuthLocals } from "../../middleware/identity-recruiter-auth.js";
import { MembershipError } from "./membership-error.js";
import { parseCompanyId, parseCompanyRole, parseIdentityUserId, parseMembershipPrecondition } from "./membership-input.js";
import {
    changeMemberRole,
    leaveCompany,
    listMembers,
    presentMember,
    removeMember,
    resolveRecruiterCompany,
    resolveRecruitingMembership,
} from "./membership-service.js";

type RecruiterResponse = Response<unknown, RecruiterAuthLocals>;

function requireFields(body: unknown, fields: string[]) {
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).length !== fields.length || !fields.every(field => Object.hasOwn(body, field))) {
        throw new MembershipError(400, "Invalid membership request body");
    }
    return body as Record<string, unknown>;
}

export async function getMembers(req: Request, res: RecruiterResponse) {
    const companyId = parseCompanyId(req.params.companyId);
    res.json({ members: await listMembers(companyId, res.locals.identityUserId) });
}

export async function patchMember(req: Request, res: RecruiterResponse) {
    const companyId = parseCompanyId(req.params.companyId);
    const userId = parseIdentityUserId(req.params.userId);
    const role = parseCompanyRole(requireFields(req.body, ["role"]).role);
    res.json(presentMember(await changeMemberRole(companyId, res.locals.identityUserId, userId, role, parseMembershipPrecondition(req.get("If-Match")))));
}

export async function deleteMyMembership(req: Request, res: RecruiterResponse) {
    const tag = parseMembershipPrecondition(req.get("If-Match"));
    if (!tag) throw new MembershipError(428, "Membership If-Match header is required");
    await leaveCompany(res.locals.identityUserId, tag);
    res.sendStatus(204);
}

export async function deleteMember(req: Request, res: RecruiterResponse) {
    const companyId = parseCompanyId(req.params.companyId);
    const userId = parseIdentityUserId(req.params.userId);
    await removeMember(companyId, res.locals.identityUserId, userId, parseMembershipPrecondition(req.get("If-Match")));
    res.sendStatus(204);
}

export async function getRecruitingMembership(req: Request, res: Response) {
    const companyId = parseCompanyId(req.params.companyId);
    const userId = parseIdentityUserId(req.params.userId);
    res.json(await resolveRecruitingMembership(companyId, userId));
}

export async function getRecruiterCompany(req: Request, res: Response) {
    const userId = parseIdentityUserId(req.params.userId);
    res.json(await resolveRecruiterCompany(userId));
}
