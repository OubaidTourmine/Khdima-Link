import type { ErrorRequestHandler } from "express";

import { AppError } from "../utils/app-error.js";

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
    console.error("[notification-service] request error:", err);

    if (res.headersSent) {
        next(err);
        return;
    }

    if (err instanceof AppError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
    }

    res.status(500).json({ error: "Internal server error" });
};
