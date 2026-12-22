import crypto from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { env } from "../../config/env";

const issuer = "hireflow-identity";
const privateKey = crypto.createPrivateKey({
    key: Buffer.from(env.JWT_PRIVATE_KEY_B64, "base64"),
    format: "der",
    type: "pkcs8",
});
const publicKey = crypto.createPublicKey({
    key: Buffer.from(env.JWT_PUBLIC_KEY_B64, "base64"),
    format: "der",
    type: "spki",
});

export async function signAccessToken(user: {
    id: string;
    role: string;
    email: string;
    firstName: string;
    lastName: string;
}, authenticatedAt?: Date | null) {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
        role: user.role,
        ...(authenticatedAt && { auth_time: Math.floor(authenticatedAt.getTime() / 1000) }),
    })
        .setProtectedHeader({ alg: "EdDSA", typ: "JWT" })
        .setSubject(user.id)
        .setIssuer(issuer)
        .setJti(crypto.randomUUID())
        .setIssuedAt(now)
        .setExpirationTime(env.ACCESS_TOKEN_TTL)
        .sign(privateKey);
}

export async function verifyAccessToken(token: string) {
    const { payload } = await jwtVerify(token, publicKey, {
        algorithms: ["EdDSA"],
        issuer,
        requiredClaims: ["sub", "role", "jti", "iat", "exp"],
    });
    return payload;
}

export function generateRefreshToken() {
    return crypto.randomBytes(32).toString("base64url");
}

export function hashToken(token: string) {
    return crypto.createHash("sha256").update(token).digest("hex");
}
