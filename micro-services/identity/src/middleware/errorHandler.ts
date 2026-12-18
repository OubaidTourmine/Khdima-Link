import type { ErrorRequestHandler } from "express";

export class HttpError extends Error {
    constructor(public readonly statusCode: number, message: string) {
        super(message);
        this.name = "HttpError";
    }
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
        next(error);
        return;
    }

    if (error instanceof HttpError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
    }

    if (error instanceof SyntaxError && "body" in error) {
        res.status(400).json({ error: "Malformed JSON" });
        return;
    }

    console.error("Unhandled request error", error);
    res.status(500).json({ error: "Internal server error" });
};
