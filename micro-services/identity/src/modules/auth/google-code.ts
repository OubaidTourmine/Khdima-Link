import type { RequestHandler } from "express";
import { env } from "../../config/env";
import { HttpError } from "../../middleware/errorHandler";

// Exchange popup codes before the existing ID token validation and MFA checks.
export function exchangeGoogleCode(field: "idToken" | "googleIdToken"): RequestHandler {
    return async (req, _res, next) => {
        const code = req.body?.googleCode;
        if (code === undefined) return next();
        if (typeof code !== "string" || !code || code.length > 4096)
            throw new HttpError(400, "Invalid Google code");

        const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, FRONTEND_URL } = env;
        if (!FRONTEND_URL || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || GOOGLE_CLIENT_SECRET === GOOGLE_CLIENT_ID)
            throw new HttpError(503, "Google sign-in is not configured");
        const origin = new URL(FRONTEND_URL).origin;
        if (req.get("Origin") !== origin || !req.is("application/json"))
            throw new HttpError(403, "Invalid Google sign-in request");

        const response = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(8000),
            body: new URLSearchParams({
                code,
                client_id: GOOGLE_CLIENT_ID,
                client_secret: GOOGLE_CLIENT_SECRET,
                redirect_uri: origin,
                grant_type: "authorization_code",
            }),
        }).catch(() => { throw new HttpError(502, "Google sign-in unavailable"); });
        const data = await response.json().catch(() => null);
        if (!response.ok || typeof data?.id_token !== "string") {
            if (data?.error === "invalid_grant") throw new HttpError(401, "Invalid Google credential");
            throw new HttpError(502, "Google sign-in unavailable");
        }
        req.body[field] = data.id_token;
        delete req.body.googleCode;
        next();
    };
}
