import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

// This credential is shared only between Identity and Company & Jobs.
export const requireIdentityDeletionService: RequestHandler = (req, res, next) => {
    const expected = process.env.IDENTITY_RECRUITER_LOOKUP_TOKEN?.trim();
    if (!expected) {
        res.status(503).json({ error: "Identity integration unavailable" });
        return;
    }
    const token = /^Bearer ([^\s,]+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    const digest = (value: string) => createHash("sha256").update(value).digest();
    if (!token || !timingSafeEqual(digest(token), digest(expected))) {
        res.status(401).json({ error: "Unauthorized" });
        return;
    }
    next();
};
