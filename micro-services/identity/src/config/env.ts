import { z } from "zod";

const optionalNonEmptyString = z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().min(1).optional(),
);
const optionalUrl = z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().url().optional(),
);

const schema = z.object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    DATABASE_URL: z.string().min(1),
    JWT_PRIVATE_KEY_B64: z.string().min(1),
    JWT_PUBLIC_KEY_B64: z.string().min(1),
    IDENTITY_RECRUITER_LOOKUP_TOKEN: z.string().optional(),
    IDENTITY_DISPLAY_NAMES_TOKEN: z.string().optional(),
    ACCESS_TOKEN_TTL: z.string().regex(/^\d+(s|m|h|d)$/).default("15m"),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).optional(),
    REFRESH_TTL_SHORT: z.coerce.number().int().min(1).max(365).optional(),
    REFRESH_TTL_LONG: z.coerce.number().int().min(1).max(365).default(30),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: optionalNonEmptyString,
    FORTYTWO_CLIENT_ID: optionalNonEmptyString,
    FORTYTWO_CLIENT_SECRET: optionalNonEmptyString,
    FORTYTWO_REDIRECT_URI: optionalUrl,
    FRONTEND_URL: optionalUrl,
    TOTP_ENCRYPTION_KEY_B64: z.string().optional().refine((value) => {
        if (!value) return true;
        const key = Buffer.from(value, "base64");
        return key.length === 32 && key.toString("base64") === value;
    }, "TOTP_ENCRYPTION_KEY_B64 must be base64 for exactly 32 bytes"),
});

const parsedEnv = schema.parse(process.env);

export const env = {
    ...parsedEnv,
    REFRESH_TTL_SHORT: parsedEnv.REFRESH_TTL_SHORT ?? parsedEnv.REFRESH_TOKEN_TTL_DAYS ?? 7,
};
