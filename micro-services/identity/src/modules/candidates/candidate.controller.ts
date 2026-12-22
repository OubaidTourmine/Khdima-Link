import type { Request, Response } from "express";
import { HttpError } from "../../middleware/errorHandler";
import * as candidateService from "./candidate.service";

function candidateUserId(res: Response) {
    if (res.locals.auth?.role !== "CANDIDATE") throw new HttpError(403, "Insufficient permissions");
    return res.locals.auth.userId as string;
}

export async function getMyProfile(_req: Request, res: Response) {
    res.json({ profile: await candidateService.getMyCandidateProfile(candidateUserId(res)) });
}

export async function patchMyProfile(req: Request, res: Response) {
    res.json({ profile: await candidateService.patchMyCandidateProfile(candidateUserId(res), req.body) });
}
