import "dotenv/config";
import { createPublicKey } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { jwtVerify } from "jose";

import { isIdentityUserId } from "../chat-access-policy.js";
import type { ChatActor } from "../chat-access-policy.js";
import { resolveMockActor } from "../development-context-provider.js";
import { isCurrentIdentitySession } from "../lib/identity-session.js";

function readIdentityKey(encoded: string | undefined) {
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

const publicKey = readIdentityKey(process.env.JWT_PUBLIC_KEY_B64?.trim());

export async function authenticateChatActor(credential: unknown): Promise<ChatActor | undefined> {
    if (typeof credential !== "string") return undefined;

    const legacy = resolveMockActor(credential);
    if (legacy) return legacy;
    if (!publicKey) return undefined;

    try {
        const { payload } = await jwtVerify(credential, publicKey, {
            algorithms: ["EdDSA"],
            issuer: "hireflow-identity",
            typ: "JWT",
            requiredClaims: ["sub", "role", "jti", "iat", "exp"],
        });
        const { sub, role, aud, jti, exp, iat } = payload;
        if (!isIdentityUserId(sub) || (role !== "CANDIDATE" && role !== "RECRUITER") || aud !== undefined ||
            typeof jti !== "string" || !jti || typeof exp !== "number" || !Number.isSafeInteger(exp) ||
            !Number.isSafeInteger(iat)) {
            return undefined;
        }
        if (!await isCurrentIdentitySession(credential, sub, role)) return undefined;
        return { userId: sub.toLowerCase(), role, expiresAt: exp };
    } catch {
        return undefined;
    }
}

export async function requireChatActor(req: Request, res: Response<unknown, { actor: ChatActor }>, next: NextFunction) {
    res.set("Cache-Control", "no-store");
    const credential = /^Bearer +([^\s,]+)$/i.exec(req.get("authorization") ?? "")?.[1];
    const actor = await authenticateChatActor(credential);
    if (!actor) {
        res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Authentication failed" });
        return;
    }
    res.locals.actor = actor;
    next();
}
