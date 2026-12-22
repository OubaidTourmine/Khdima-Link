import type { RequestHandler } from "express";

import { AppError } from "../utils/app-error.js";

export type NotificationRole = "CANDIDATE" | "RECRUITER";

export function requireRole(role: NotificationRole): RequestHandler {
    return (_req, res, next) => {
        if (res.locals.userRole !== role) {
            next(new AppError("Forbidden", 403));
            return;
        }
        next();
    };
}
