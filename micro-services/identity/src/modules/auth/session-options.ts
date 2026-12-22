import type { CookieOptions } from "express";
import { env } from "../../config/env";

const DAY_MS = 86_400_000;

export const REFRESH_COOKIE_NAME = "refresh_token";

export function getSessionOptions(rememberMe: boolean, now: Date = new Date()) {
    const ttlDays = rememberMe ? env.REFRESH_TTL_LONG : env.REFRESH_TTL_SHORT;
    const cookieOptions: CookieOptions = {
        httpOnly: true,
        secure: env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/auth",
    };

    if (rememberMe) cookieOptions.maxAge = ttlDays * DAY_MS;

    return {
        expiresAt: new Date(now.getTime() + ttlDays * DAY_MS),
        cookieOptions,
    };
}
