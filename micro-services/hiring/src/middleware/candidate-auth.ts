import "dotenv/config";
import type { NextFunction, Request, Response } from "express";
import { createIdentityVerifier } from "./identity-auth.js";

export type CandidateAuthLocals = {
    candidateAuth: { userId: string; role: "CANDIDATE" };
};

export function createRequireCandidate(encodedKey = process.env.JWT_PUBLIC_KEY_B64) {
    const verifyIdentity = createIdentityVerifier(encodedKey);

    return async function requireCandidate(req: Request, res: Response<unknown, CandidateAuthLocals>, next: NextFunction) {
        const userId = await verifyIdentity(req, res, "CANDIDATE");
        res.locals.candidateAuth = { userId, role: "CANDIDATE" };
        next();
    };
}

export const requireCandidate = createRequireCandidate();
