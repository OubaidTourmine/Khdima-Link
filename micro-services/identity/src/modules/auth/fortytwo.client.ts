import { env } from "../../config/env";
import type { OAuthErrorCode } from "./oauth.errors";

const TOKEN_URL = "https://api.intra.42.fr/oauth/token";
const PROFILE_URL = "https://api.intra.42.fr/v2/me";
const REQUEST_TIMEOUT_MS = 10_000;

export type FortytwoProfile = {
    id: string;
    login: string;
    email: string;
    firstName: string;
    lastName: string;
    imageLink: string | null;
};

export class FortytwoClientError extends Error {
    constructor(public readonly code: Extract<OAuthErrorCode, "oauth_failed" | "oauth_email_missing">) {
        super(code);
        this.name = "FortytwoClientError";
    }
}

export function getFortytwoOAuthConfig() {
    if (!env.FORTYTWO_CLIENT_ID || !env.FORTYTWO_CLIENT_SECRET || !env.FORTYTWO_REDIRECT_URI || !env.FRONTEND_URL) {
        return null;
    }
    return {
        clientId: env.FORTYTWO_CLIENT_ID,
        clientSecret: env.FORTYTWO_CLIENT_SECRET,
        redirectUri: env.FORTYTWO_REDIRECT_URI,
        frontendUrl: env.FRONTEND_URL,
    };
}

async function fetchJsonWithTimeout(url: string, init: RequestInit, fetchImplementation: typeof fetch) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const response = await fetchImplementation(url, { ...init, signal: controller.signal });
        if (!response.ok) throw new FortytwoClientError("oauth_failed");
        return await response.json() as unknown;
    } finally {
        clearTimeout(timeout);
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function fetchProfileForCode(code: string, fetchImplementation: typeof fetch = fetch): Promise<FortytwoProfile> {
    const config = getFortytwoOAuthConfig();
    if (!config) throw new FortytwoClientError("oauth_failed");

    try {
        const tokenBody = new URLSearchParams({
            grant_type: "authorization_code",
            client_id: config.clientId,
            client_secret: config.clientSecret,
            code,
            redirect_uri: config.redirectUri,
        });
        const token = await fetchJsonWithTimeout(TOKEN_URL, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: tokenBody.toString(),
        }, fetchImplementation);
        if (!isRecord(token) || typeof token.access_token !== "string" || !token.access_token) {
            throw new FortytwoClientError("oauth_failed");
        }

        const rawProfile = await fetchJsonWithTimeout(PROFILE_URL, {
            headers: { Authorization: `Bearer ${token.access_token}` },
        }, fetchImplementation);
        if (!isRecord(rawProfile)) throw new FortytwoClientError("oauth_failed");

        const email = typeof rawProfile.email === "string" ? rawProfile.email.trim() : "";
        if (!email) throw new FortytwoClientError("oauth_email_missing");

        const id = rawProfile.id;
        if ((typeof id !== "number" && typeof id !== "string") || String(id).trim() === "") {
            throw new FortytwoClientError("oauth_failed");
        }

        const image = isRecord(rawProfile.image) ? rawProfile.image : undefined;
        const imageLink = image && typeof image.link === "string" ? image.link : null;

        return {
            id: String(id),
            login: typeof rawProfile.login === "string" ? rawProfile.login : "",
            email,
            firstName: typeof rawProfile.first_name === "string" ? rawProfile.first_name : "",
            lastName: typeof rawProfile.last_name === "string" ? rawProfile.last_name : "",
            imageLink,
        };
    } catch (error) {
        if (error instanceof FortytwoClientError) throw error;
        throw new FortytwoClientError("oauth_failed");
    }
}

export const fortytwoClient = { fetchProfileForCode };
