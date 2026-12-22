import type { RequestHandler } from "express";

import { verifyAccessToken } from "../lib/jwt.js";
import { AppError } from "../utils/app-error.js";
import { isUuid } from "../utils/uuid.js";

export const requireUser: RequestHandler = async (req, res, next) => {
    // Compose proxies browser requests directly, without an authenticating gateway.
    if (process.env.NOTIFICATION_AUTH_MODE === "bearer") {
        const token = /^Bearer ([^\s,]+)$/i.exec(req.get("authorization") ?? "")?.[1];
        if (!token) return next(new AppError("Unauthorized", 401));
        try {
            const identity = await verifyAccessToken(token);
            res.locals.userId = identity.userId;
            res.locals.userRole = identity.role;
        } catch {
            return next(new AppError("Unauthorized", 401));
        }
    } else {
        // Only for deployments behind a trusted gateway.
        const userId = req.get("x-user-id");
        if (!isUuid(userId)) return next(new AppError("Unauthorized", 401));
        res.locals.userId = userId;
        const role = req.get("x-user-role");
        res.locals.userRole = role === "CANDIDATE" || role === "RECRUITER" ? role : undefined;
    }
    next();
};
