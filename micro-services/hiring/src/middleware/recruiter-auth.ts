import "dotenv/config";
import type { NextFunction, Request, Response } from "express";
import { createIdentityVerifier } from "./identity-auth.js";

export type RecruiterAuthLocals = { recruiterUserId: string };

const verifyIdentity = createIdentityVerifier();

export async function requireRecruiter(req: Request, res: Response<unknown, RecruiterAuthLocals>, next: NextFunction) {
    const userId = await verifyIdentity(req, res, "RECRUITER");
    res.locals.recruiterUserId = userId.toLowerCase();
    next();
}
