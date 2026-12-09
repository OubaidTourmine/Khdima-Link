import crypto from "node:crypto";
import * as OTPAuth from "otpauth";
import { env } from "../../config/env";
import { HttpError } from "../../middleware/errorHandler";

function encryptionKey() {
    const encoded = env.TOTP_ENCRYPTION_KEY_B64;
    if (!encoded) throw new HttpError(503, "Two-factor authentication is not configured");
    const key = Buffer.from(encoded, "base64");
    if (key.length !== 32) throw new HttpError(503, "Two-factor authentication is not configured");
    return key;
}

export function encryptTotpSecret(secret: string) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
    return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
}

export function decryptTotpSecret(encrypted: string) {
    const key = encryptionKey();
    try {
        const [ivPart, tagPart, ciphertextPart] = encrypted.split(".");
        if (!ivPart || !tagPart || !ciphertextPart) throw new Error("Malformed encrypted secret");
        const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivPart, "base64url"));
        decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
        return Buffer.concat([
            decipher.update(Buffer.from(ciphertextPart, "base64url")),
            decipher.final(),
        ]).toString("utf8");
    } catch {
        throw new HttpError(500, "Could not read the stored two-factor secret");
    }
}

export function createTotp(secret: string, email: string) {
    return new OTPAuth.TOTP({
        issuer: "HireFlow",
        label: email,
        algorithm: "SHA1",
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secret),
    });
}

export function verifyTotp(secret: string, token: string, lastUsedStep: bigint | null) {
    if (!/^\d{6}$/.test(token)) return null;
    const totp = createTotp(secret, "HireFlow");
    const timestamp = Date.now();
    const counter = totp.counter({ timestamp });
    const delta = totp.validate({
        token,
        timestamp,
        window: 1,
        afterCounter: lastUsedStep === null ? undefined : Number(lastUsedStep),
    });
    return delta === null ? null : BigInt(counter + delta);
}

export function createRecoveryCodes() {
    return Array.from({ length: 10 }, () => crypto.randomBytes(16).toString("hex").toUpperCase());
}

export function hashRecoveryCode(code: string) {
    const normalized = code.replace(/[^a-z0-9]/gi, "").toUpperCase();
    return crypto.createHash("sha256").update(normalized).digest("hex");
}

export function createTotpEnrollment(email: string) {
    const secret = new OTPAuth.Secret({ size: 20 }).base32;
    return { secret, uri: createTotp(secret, email).toString() };
}
