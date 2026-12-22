import multer from "multer";
import { AppError } from "../utils/app-error.js";

import type {
    Request,
    Response,
    NextFunction
} from "express";

export function errorHandler(
    err: Error,
    req: Request,
    res: Response,
    next: NextFunction
): void {

    if (err instanceof SyntaxError && "type" in err && err.type === "entity.parse.failed") {
        res.status(400).json({ error: "Invalid JSON body" });
        return;
    }

    if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
            res.status(413).json({ error: "CV must be 5 MB or smaller" });
            return;
        }
        if (err.code === "LIMIT_UNEXPECTED_FILE" || err.code === "LIMIT_FILE_COUNT") {
            res.status(400).json({ error: "Upload exactly one file in the 'file' field" });
            return;
        }
        res.status(400).json({ error: "Invalid upload" });
        return;
    }

    const prismaError = err as Error & {
        code?: string;
        meta?: {
            modelName?: string;
        };
    };

    if (
        prismaError.code === "P2002" &&
        prismaError.meta?.modelName === "Application"
    ) {
        res.status(409).json({
            error: "You have already applied to this job"
        });
        return;
    }

    if (err instanceof AppError) {
        res.status(err.statusCode).json({
            error: err.message
        });
        return;
    }
    console.error(err);

    res.status(500).json({
        error: "Internal server error"
    });
}
