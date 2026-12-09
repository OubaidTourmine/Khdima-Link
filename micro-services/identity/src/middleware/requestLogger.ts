import type { RequestHandler } from "express";

export const requestLogger: RequestHandler = (req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
        console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - startedAt}ms`);
    });
    next();
};
