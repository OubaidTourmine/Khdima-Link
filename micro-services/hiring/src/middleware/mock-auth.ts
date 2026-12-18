import type { Request, Response, NextFunction } from "express";
import { AppError } from "../utils/app-error.js";

export function mockAuth(
    _req: Request,
    res: Response,
    next: NextFunction
) {
    if (process.env.NODE_ENV !== "development") {
        throw new AppError(401, "Unauthorized");
    }
    res.locals.candidateId = 10;
    next();
}
