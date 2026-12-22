import { createPublicKey, type KeyObject } from "node:crypto";

import { jwtVerify } from "jose";

import { getEnv } from "../config/env.js";
import { isUuid } from "../utils/uuid.js";
import { isCurrentIdentitySession } from "./identity-session.js";

const issuer = "hireflow-identity";
let publicKey: KeyObject | null = null;

export function initializeJwtVerifier(): void {
    if (publicKey) return;

    try {
        const encodedKey = getEnv().JWT_PUBLIC_KEY_B64.trim();
        const keyDer = Buffer.from(encodedKey, "base64");
        if (keyDer.length === 0 || keyDer.toString("base64") !== encodedKey) {
            throw new Error("invalid base64");
        }

        const key = createPublicKey({ key: keyDer, format: "der", type: "spki" });
        if (key.asymmetricKeyType !== "ed25519") {
            throw new Error("unexpected key algorithm");
        }
        publicKey = key;
    } catch {
        throw new Error("JWT_PUBLIC_KEY_B64 must contain a valid EdDSA SPKI public key");
    }
}

export type IdentityRole = "CANDIDATE" | "RECRUITER";

export async function verifyAccessToken(token: string): Promise<{ userId: string; role?: IdentityRole }> {
    initializeJwtVerifier();

    const { payload } = await jwtVerify(token, publicKey!, {
        algorithms: ["EdDSA"],
        issuer,
        requiredClaims: ["sub", "exp"],
    });

    if (!isUuid(payload.sub)) {
        throw new Error("Invalid access token");
    }

    const role = payload.role === "CANDIDATE" || payload.role === "RECRUITER"
        ? payload.role
        : undefined;
    if (!await isCurrentIdentitySession(token, payload.sub, String(payload.role ?? ""))) {
        throw new Error("Inactive or invalid account");
    }

    return { userId: payload.sub, ...(role ? { role } : {}) };
}
