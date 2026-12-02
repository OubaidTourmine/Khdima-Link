import type { Request, Response, NextFunction } from "express";

export function mockAuth(
    req: Request,
    res: Response,
    next: NextFunction
) {
    res.locals.candidateId = 10;
    next();
}