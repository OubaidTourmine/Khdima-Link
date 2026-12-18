import type { ErrorRequestHandler } from "express";
import { ChatAuthorizationUnavailable } from "../clients/hiring-client.js";

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (res.headersSent) {
        next(error);
        return;
    }
    if (error instanceof ChatAuthorizationUnavailable) {
        res.status(503).json({ error: "Chat authorization unavailable" });
        return;
    }
    if (typeof error === "object" && error !== null && "type" in error) {
        if (error.type === "entity.parse.failed") {
            res.status(400).json({ error: "Invalid JSON body" });
            return;
        }
        if (error.type === "entity.too.large") {
            res.status(413).json({ error: "Request body too large" });
            return;
        }
        if (error.type === "charset.unsupported" || error.type === "encoding.unsupported") {
            res.status(415).json({ error: "Unsupported media type" });
            return;
        }
    }

    console.error(error);
    res.status(500).json({ error: "Internal server error" });
};
