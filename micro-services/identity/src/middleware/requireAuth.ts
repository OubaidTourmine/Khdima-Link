import { Request, Response, NextFunction } from "express";
import { verifyAccessToken } from "../modules/auth/tokens";
import { HttpError } from "./errorHandler";
import { prisma } from "../db/prisma";
import type { Role } from "@prisma/client";

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new HttpError(401, "Missing token");

    let payload;
    try {
        payload = await verifyAccessToken(header.slice(7));
    } catch {
        throw new HttpError(401, "Invalid or expired token");
    }
    const userId = payload.sub;
    if (typeof userId !== "string") throw new HttpError(401, "Invalid or expired token");
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, status: true, mfaEnabledAt: true },
    });
    if (!user || user.status !== "ACTIVE") throw new HttpError(401, "Inactive or invalid account");
    if (user.mfaEnabledAt && (typeof payload.iat !== "number" || payload.iat < Math.floor(user.mfaEnabledAt.getTime() / 1000))) {
        throw new HttpError(401, "Sign in again with two-factor authentication");
    }
    res.locals.auth = {userId: user.id, role: user.role};
    next();
}

export function requireRole(...roles: Role[]) {
    return (_req: Request, res: Response, next: NextFunction) => {
        if (!res.locals.auth || !roles.includes(res.locals.auth.role)) {
            next(new HttpError(403, "Insufficient permissions"));
            return;
        }
        next();
    };
}
