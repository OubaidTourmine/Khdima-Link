import { Request, Response } from "express";
import { HttpError } from "../../middleware/errorHandler";
import * as authService from "./auth.service";
import { getSessionOptions, REFRESH_COOKIE_NAME } from "./session-options";
import { adminUsersQuerySchema } from "./auth.schemas";
import * as mfaService from "./mfa.service";
import type { z } from "zod";
import type { mfaEnrollmentSchema } from "./auth.schemas";

const noStore = (res: Response) => res.setHeader("Cache-Control", "no-store");

export async function register(req: Request, res: Response) {
    const user = await authService.register(req.body);
    res.status(201).json({ user });
}

export async function login(req: Request, res: Response) {
    noStore(res);
    const result = await authService.login(req.body);
    if ("mfaRequired" in result) {
        res.status(202).json(result);
        return;
    }
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getSessionOptions(result.rememberMe).cookieOptions);
    res.json({ accessToken: result.accessToken, user: result.user });
}

export async function googleLogin(req: Request, res: Response) {
    noStore(res);
    const result = await authService.googleLogin(req.body);
    if ("mfaRequired" in result) {
        res.status(202).json(result);
        return;
    }
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getSessionOptions(result.rememberMe).cookieOptions);
    res.json({ accessToken: result.accessToken, user: result.user });
}

export async function linkGoogle(req: Request, res: Response) {
    const user = await authService.linkGoogleAccount(res.locals.auth.userId, req.body.idToken);
    res.json({ user });
}

export async function mfaEnrollment(req: Request, res: Response) {
    await authService.reauthenticateForMfa(res.locals.auth.userId, req.body as z.infer<typeof mfaEnrollmentSchema>);
    noStore(res);
    res.json(await mfaService.startEnrollment(res.locals.auth.userId));
}

export async function enableMfa(req: Request, res: Response) {
    noStore(res);
    res.json(await mfaService.enable(res.locals.auth.userId, req.body.code));
}

export async function completeMfaLogin(req: Request, res: Response) {
    noStore(res);
    const sessionUser = await mfaService.completeLoginChallenge(req.body.challengeToken, req.body.code);
    const { accessToken, refreshToken, user, rememberMe } = await authService.issueSession(
        sessionUser,
        undefined,
        req.body.rememberMe ?? false,
    );
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getSessionOptions(rememberMe).cookieOptions);
    res.json({ accessToken, user });
}

export async function disableMfa(req: Request, res: Response) {
    res.json(await mfaService.disable(res.locals.auth.userId, req.body.code));
}

export async function regenerateMfaCodes(req: Request, res: Response) {
    noStore(res);
    res.json(await mfaService.regenerateRecoveryCodes(res.locals.auth.userId, req.body.code));
}

export async function mfaStatus(_req: Request, res: Response) {
    res.json(await mfaService.status(res.locals.auth.userId));
}

export async function refresh(req: Request, res: Response) {
    noStore(res);
    const raw = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!raw) throw new HttpError(401, "Missing refresh token");

    const { accessToken, refreshToken, user, rememberMe } = await authService.refresh(raw);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, getSessionOptions(rememberMe).cookieOptions);
    res.json({ accessToken, user });
}

export async function logout(req: Request, res: Response) {
    const raw = req.cookies?.[REFRESH_COOKIE_NAME];
    if (raw) await authService.logout(raw);
    res.clearCookie(REFRESH_COOKIE_NAME, getSessionOptions(false).cookieOptions);
    res.status(204).end();
}

export async function me(_req: Request, res: Response) {
    const user = await authService.getMe(res.locals.auth.userId);
    res.json({ user });
}

export async function adminUsers(req: Request, res: Response) {
    const query = adminUsersQuerySchema.safeParse(req.query);
    if (!query.success) throw new HttpError(400, "Invalid pagination parameters");
    res.json(await authService.listUsers(query.data.limit, query.data.offset));
}

export async function adminUpdateUser(req: Request, res: Response) {
    const userId = req.params.id;
    if (typeof userId !== "string") throw new HttpError(400, "Invalid user ID");
    res.json({ user: await authService.updateUser(userId, req.body) });
}
