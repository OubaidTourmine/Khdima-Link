import { createPublicKey } from "node:crypto";
import type { Request, Response } from "express";
import { jwtVerify } from "jose";
import type { JWTPayload } from "jose";
import { AppError } from "../utils/app-error.js";
import { isCurrentIdentitySession } from "../lib/identity-session.js";

const identityIssuer = "hireflow-identity";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const recruiterUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const bearerJwtPattern = /^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;

function readIdentityPublicKey(encodedKey: string | undefined) {
    const encoded = encodedKey?.trim();
    if (!encoded) return undefined;

    const der = Buffer.from(encoded, "base64");
    if (der.toString("base64") !== encoded) return undefined;

    try {
        const key = createPublicKey({ key: der, format: "der", type: "spki" });
        return key.asymmetricKeyType === "ed25519" ? key : undefined;
    } catch {
        return undefined;
    }
}

function unauthorized(res: Response): never {
    res.set("WWW-Authenticate", "Bearer");
    throw new AppError(401, "Unauthorized");
}

export function createIdentityVerifier(encodedKey = process.env.JWT_PUBLIC_KEY_B64) {
    const publicKey = readIdentityPublicKey(encodedKey);

    return async function verifyIdentity(req: Request, res: Response, role: "CANDIDATE" | "RECRUITER") {
        res.set("Cache-Control", "no-store");
        const token = bearerJwtPattern.exec(req.get("Authorization") ?? "")?.[1];
        if (!token) unauthorized(res);
        if (!publicKey) throw new AppError(503, role === "CANDIDATE" ? "Candidate authentication unavailable" : "Recruiter authentication unavailable");

        let payload: JWTPayload;
        try {
            ({ payload } = await jwtVerify(token, publicKey, {
                algorithms: ["EdDSA"],
                issuer: identityIssuer,
                typ: "JWT",
                requiredClaims: ["sub", "role", "jti", "iat", "exp"],
            }));
        } catch {
            unauthorized(res);
        }

        // Identity currently issues access tokens without an audience.
        const subjectPattern = role === "RECRUITER" ? recruiterUuidPattern : uuidPattern;
        if (payload.aud !== undefined || typeof payload.sub !== "string" || !subjectPattern.test(payload.sub) ||
            typeof payload.jti !== "string" || !payload.jti || !Number.isSafeInteger(payload.iat) ||
            !Number.isSafeInteger(payload.exp)) {
            unauthorized(res);
        }
        if (payload.role !== role) throw new AppError(403, "Forbidden");
        if (!await isCurrentIdentitySession(token, payload.sub, role)) unauthorized(res);

        return payload.sub;
    };
}
