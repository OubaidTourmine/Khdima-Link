import crypto from "node:crypto";
import type { Request, Response } from "express";
import { env } from "../../config/env";
import { HttpError } from "../../middleware/errorHandler";
import { getSessionOptions, REFRESH_COOKIE_NAME } from "./session-options";
import { fortytwoClient, FortytwoClientError, getFortytwoOAuthConfig } from "./fortytwo.client";
import { OAUTH_NOT_CONFIGURED_CODE, OAUTH_REDIRECT_ERROR_CODES } from "./oauth.errors";
import { fortytwoCallbackQuerySchema, fortytwoStartQuerySchema, oauthStateCookieSchema } from "./oauth.schemas";
import { loginWithFortytwo } from "./oauth.service";

const STATE_COOKIE = "oauth_state";
const STATE_COOKIE_MAX_AGE_MS = 5 * 60 * 1000;

const stateCookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/auth/42",
    maxAge: STATE_COOKIE_MAX_AGE_MS,
};

function clearStateCookie(res: Response) {
    const { maxAge: _maxAge, ...clearOptions } = stateCookieOptions;
    res.clearCookie(STATE_COOKIE, clearOptions);
}

function respondNotConfigured(res: Response) {
    res.status(503).json({ error: "42 OAuth is not configured", code: OAUTH_NOT_CONFIGURED_CODE });
}

function redirectToLogin(res: Response, frontendUrl: string, code: (typeof OAUTH_REDIRECT_ERROR_CODES)[number]) {
    const url = frontendRoute(frontendUrl, "/login");
    url.searchParams.set("error", code);
    res.redirect(302, url.toString());
}

function redirectToCallback(res: Response, frontendUrl: string) {
    const url = frontendRoute(frontendUrl, "/oauth/callback");
    res.redirect(302, url.toString());
}

function frontendRoute(frontendUrl: string, route: string) {
    const url = new URL(frontendUrl);
    url.pathname = `${url.pathname.replace(/\/+$/, "")}${route}`;
    url.search = "";
    url.hash = "";
    return url;
}

function statesMatch(received: string, expected: string) {
    const receivedBytes = Buffer.from(received, "utf8");
    const expectedBytes = Buffer.from(expected, "utf8");
    if (receivedBytes.length !== expectedBytes.length) return false;
    return crypto.timingSafeEqual(receivedBytes, expectedBytes);
}

function readStateCookie(value: unknown) {
    if (typeof value !== "string") return null;
    try {
        const parsed = oauthStateCookieSchema.safeParse(JSON.parse(value));
        return parsed.success ? parsed.data : null;
    } catch {
        return null;
    }
}

export async function startFortytwo(req: Request, res: Response) {
    const config = getFortytwoOAuthConfig();
    if (!config) {
        respondNotConfigured(res);
        return;
    }

    const query = fortytwoStartQuerySchema.safeParse(req.query);
    if (!query.success) throw new HttpError(400, "Invalid rememberMe query parameter");

    const state = crypto.randomBytes(32).toString("hex");
    const rememberMe = query.data.rememberMe === "true";
    res.cookie(STATE_COOKIE, JSON.stringify({ state, rememberMe }), stateCookieOptions);

    const authorizationUrl = new URL("https://api.intra.42.fr/oauth/authorize");
    authorizationUrl.search = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: "code",
        scope: "public",
        state,
    }).toString();
    res.redirect(302, authorizationUrl.toString());
}

export async function fortytwoCallback(req: Request, res: Response) {
    const query = fortytwoCallbackQuerySchema.safeParse(req.query);
    const stateCookie = req.cookies?.[STATE_COOKIE];
    clearStateCookie(res);

    const config = getFortytwoOAuthConfig();
    if (!config) {
        respondNotConfigured(res);
        return;
    }

    if (query.success && query.data.error) {
        redirectToLogin(res, config.frontendUrl, "oauth_denied");
        return;
    }

    const callbackState = query.success ? query.data.state : undefined;
    const storedState = readStateCookie(stateCookie);
    if (!callbackState || !storedState || !statesMatch(callbackState, storedState.state)) {
        redirectToLogin(res, config.frontendUrl, "oauth_state_mismatch");
        return;
    }
    if (!query.success || !query.data.code) {
        redirectToLogin(res, config.frontendUrl, "oauth_failed");
        return;
    }

    try {
        const profile = await fortytwoClient.fetchProfileForCode(query.data.code);
        const result = await loginWithFortytwo(profile, storedState.rememberMe);
        if ("error" in result) {
            redirectToLogin(res, config.frontendUrl, result.error);
            return;
        }

        res.cookie(REFRESH_COOKIE_NAME, result.session.refreshToken, getSessionOptions(storedState.rememberMe).cookieOptions);
        redirectToCallback(res, config.frontendUrl);
    } catch (error) {
        const code = error instanceof FortytwoClientError ? error.code : "oauth_failed";
        redirectToLogin(res, config.frontendUrl, code);
    }
}
