import type { Request , Response } from "express";
import { pipeline } from "node:stream/promises";
import type { CandidateAuthLocals } from "../../middleware/candidate-auth.js";
import { AppError } from "../../utils/app-error.js";
import { openCvFile } from "../../utils/file-storage.js";
import { saveCv, getCvs, getCvForDownload, deleteCandidateCv } from "./cv-service.js";

function parseCvId(value: unknown) {
    if (typeof value !== "string" || !/^[0-9]+$/.test(value)) throw new AppError(400, "Invalid CV id parameter");
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) throw new AppError(400, "Invalid CV id parameter");
    return id;
}

function safeFilename(filename: string) {
    const sanitized = filename.replace(/[\x00-\x1f\x7f"/\\]/g, "");
    const fallback = sanitized.replace(/[^\x20-\x7e]/g, "") || "cv.pdf";
    const encoded = encodeURIComponent(sanitized || "cv.pdf").replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    return `filename="${fallback}"; filename*=UTF-8''${encoded}`;
}


export async function uploadCv(req : Request , res : Response<unknown, CandidateAuthLocals> )
{
    const candidateUserId = res.locals.candidateAuth.userId
    if (!req.file){
        res.status(400).json({ error: "A PDF file is required" })
        return;
    }
    if (req.file.size === 0) {
        res.status(400).json({ error: "The file is empty" });
        return;
    }
    const header = req.file.buffer.subarray(0, 5).toString("ascii");
    if (header !== "%PDF-")
    {
        res.status(415).json({ error: "Only PDF files are allowed" })
        return;
    }
    const cv = await saveCv(candidateUserId, req.file);

    res.status(201).json({
        id: cv.id,
        filename: cv.filename,
        sizeBytes: cv.sizeBytes,
        updatedAt: cv.updatedAt,
        isDefault: cv.isDefault,
        mimeType: "application/pdf",
        uploadedAt: cv.createdAt.toISOString(),
    });
}

export async function listCvs(req : Request , res : Response<unknown, CandidateAuthLocals>)
{
    const candidateUserId = res.locals.candidateAuth.userId
    const cvs = await getCvs(candidateUserId)
    res.status(200).json(cvs)
}

export async function downloadCv(req: Request, res: Response<unknown, CandidateAuthLocals>) {
    const id = parseCvId(req.params.id);
    const cv = await getCvForDownload(res.locals.candidateAuth.userId, id);
    if (!cv) throw new AppError(404, "CV not found");

    const { stream, sizeBytes } = await openCvFile(cv.storageKey, {
        logMissing: true,
        missingMessage: "CV file not found",
    });
    const disposition = req.query.inline === "1" ? "inline" : "attachment";
    res.set({
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; ${safeFilename(cv.filename)}`,
        "Content-Length": String(sizeBytes),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
    });

    try {
        await pipeline(stream, res);
    } catch {
        res.destroy();
    }
}

export async function deleteCv(req: Request, res: Response<unknown, CandidateAuthLocals>) {
    const id = parseCvId(req.params.id);
    await deleteCandidateCv(res.locals.candidateAuth.userId, id);
    res.status(204).end();
}
