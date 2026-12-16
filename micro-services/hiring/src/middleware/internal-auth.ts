import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

export const requireInternalService: RequestHandler = (req, res, next) => {
    res.set("Cache-Control", "no-store");

    const expected = process.env.HIRING_INTERNAL_TOKEN?.trim();
    if (!expected) {
        res.status(503).json({ error: "Internal service unavailable" });
        return;
    }

    const token = /^Bearer ([^\s,]+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    const recruiterToken = process.env.HIRING_DEV_RECRUITER_TOKEN?.trim();
    if (token && expected !== recruiterToken) {
        const providedHash = createHash("sha256").update(token).digest();
        const expectedHash = createHash("sha256").update(expected).digest();
        if (timingSafeEqual(providedHash, expectedHash)) {
            next();
            return;
        }
    }

    res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Unauthorized" });
};
