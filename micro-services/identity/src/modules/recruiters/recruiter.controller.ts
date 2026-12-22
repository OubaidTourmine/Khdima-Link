import type { Request, Response } from "express";
import { z } from "zod";

import { HttpError } from "../../middleware/errorHandler";
import { getTeamMemberProfiles, requireActiveRecruiter, requireActiveRecruiterByEmail } from "./recruiter.service";

const identityId = z.uuid();
const lookupBody = z.strictObject({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) });
const teamMembersBody = z.strictObject({ userIds: z.array(identityId).min(1).max(1000) });

export async function lookupTeamMembers(req: Request, res: Response) {
    const input = teamMembersBody.safeParse(req.body);
    if (!input.success) throw new HttpError(400, "Invalid userIds");
    res.json({ users: await getTeamMemberProfiles(input.data.userIds) });
}

export async function lookupRecruiterByEmail(req: Request, res: Response) {
    const input = lookupBody.safeParse(req.body);
    if (!input.success) throw new HttpError(400, "Invalid recruiter email");
    res.json(await requireActiveRecruiterByEmail(input.data.email, req.get("X-Invitation-Lookup") === "1"));
}

export async function getRecruiterEligibility(req: Request, res: Response) {
    const id = identityId.safeParse(req.params.userId);
    if (!id.success) throw new HttpError(400, "Invalid Identity user ID");

    await requireActiveRecruiter(id.data.toLowerCase());
    res.sendStatus(204);
}
