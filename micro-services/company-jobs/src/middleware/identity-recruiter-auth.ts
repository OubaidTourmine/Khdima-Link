import "dotenv/config";
import { createPublicKey } from "node:crypto";
import type { RequestHandler } from "express";
import { jwtVerify } from "jose";
import type { JWTPayload } from "jose";

import { isIdentityUserId } from "../lib/identity-user-id.js";
import { isCurrentIdentitySession } from "../lib/identity-session.js";

export type RecruiterAuthLocals = { identityUserId: string };

function readKey(encoded: string | undefined) {
    if (!encoded) return undefined;
    try {
        const der = Buffer.from(encoded, "base64");
        if (der.toString("base64") !== encoded) return undefined;
        const key = createPublicKey({ key: der, format: "der", type: "spki" });
        return key.asymmetricKeyType === "ed25519" ? key : undefined;
    } catch {
        return undefined;
    }
}

const publicKey = readKey(process.env.JWT_PUBLIC_KEY_B64?.trim());
const bearer = /^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;

export const requireIdentityRecruiter: RequestHandler<object, unknown, unknown, object, RecruiterAuthLocals> =
    async (req, res, next) => {
        res.set("Cache-Control", "no-store");
        const token = bearer.exec(req.get("Authorization") ?? "")?.[1];
        if (!token) {
            res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Unauthorized" });
            return;
        }
        if (!publicKey) {
            res.status(503).json({ error: "Recruiter authentication unavailable" });
            return;
        }

        let payload: JWTPayload;
        try {
            ({ payload } = await jwtVerify(token, publicKey, {
                algorithms: ["EdDSA"],
                issuer: "hireflow-identity",
                typ: "JWT",
                requiredClaims: ["sub", "role", "jti", "iat", "exp"],
            }));
        } catch {
            res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Unauthorized" });
            return;
        }

        if (payload.aud !== undefined || !isIdentityUserId(payload.sub) ||
            typeof payload.jti !== "string" || !payload.jti ||
            !Number.isSafeInteger(payload.iat) || !Number.isSafeInteger(payload.exp) ||
            typeof payload.role !== "string") {
            res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Unauthorized" });
            return;
        }
        if (payload.role !== "RECRUITER") {
            res.status(403).json({ error: "Recruiter access is required" });
            return;
        }
        if (!await isCurrentIdentitySession(token, payload.sub, payload.role)) {
            res.status(401).json({ error: "Unauthorized" });
            return;
        }

        res.locals.identityUserId = payload.sub.toLowerCase();
        next();
    };
