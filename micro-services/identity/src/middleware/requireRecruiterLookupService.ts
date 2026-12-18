import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

import { env } from "../config/env";
import { HttpError } from "./errorHandler";

function requireServiceToken(token: string | undefined, unavailableMessage: string): RequestHandler {
    const expected = token?.trim();
    return (req, res, next) => {
        res.set("Cache-Control", "no-store");
        if (!expected) throw new HttpError(503, unavailableMessage);

        const supplied = /^Bearer ([^\s,]+)$/i.exec(req.get("Authorization") ?? "")?.[1];
        if (supplied && timingSafeEqual(
            createHash("sha256").update(supplied).digest(),
            createHash("sha256").update(expected).digest(),
        )) {
            next();
            return;
        }

        res.set("WWW-Authenticate", "Bearer");
        throw new HttpError(401, "Unauthorized");
    };
}

export const requireRecruiterLookupService = requireServiceToken(
    env.IDENTITY_RECRUITER_LOOKUP_TOKEN, "Recruiter lookup unavailable",
);
export const requireDisplayNamesService = requireServiceToken(
    env.IDENTITY_DISPLAY_NAMES_TOKEN, "Display names lookup unavailable",
);
