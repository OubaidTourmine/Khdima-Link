import type { ErrorRequestHandler } from "express";
import { HttpError } from "../utils/http-error.js";

export const errorHandler: ErrorRequestHandler = (
    err,
    req,
    res,
    next
) => {
    if (res.headersSent) {
        next(err);
        return;
    }

    if (err instanceof HttpError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
    }

    const bodyParserErrorType = err && typeof err === "object" && "type" in err
        ? (err as { type?: unknown }).type
        : undefined;
    const isRecruiterJobsRequest = req.path === "/api/company-jobs/recruiter/jobs" ||
        req.path.startsWith("/api/company-jobs/recruiter/jobs/");
    if (bodyParserErrorType === "entity.parse.failed") {
        res.status(400).json({ error: isRecruiterJobsRequest ? "Invalid JSON body" : "invalid_json" });
        return;
    }
    if (bodyParserErrorType === "entity.too.large") {
        res.status(413).json({ error: isRecruiterJobsRequest ? "Payload too large" : "payload_too_large" });
        return;
    }
    if (bodyParserErrorType === "charset.unsupported" || bodyParserErrorType === "encoding.unsupported") {
        res.status(415).json({ error: "unsupported_media_type" });
        return;
    }
    console.error(err);

    res.status(500).json({
        error: "Internal server error"
    });
};
