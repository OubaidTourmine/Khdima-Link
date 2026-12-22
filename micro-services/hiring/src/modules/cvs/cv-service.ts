import { unlink } from "node:fs/promises";
import { resolvePath, saveFile } from "../../utils/file-storage.js";
import {
    createCv,
    countActiveCvsByCandidateUserId,
    findCvByIdAndCandidateUserId,
    findCvForDeletion,
    findCvsByCandidateUserId,
    hardDeleteCandidateCv,
    softDeleteCandidateCv,
} from "./cv-repository.js";
import { deleteCvFile } from "../../utils/file-storage.js";
import { AppError } from "../../utils/app-error.js";

export const MAX_ACTIVE_CVS_PER_CANDIDATE = 5;

function normalizeUploadFilename(filename: string) {
    const baseName = filename.split(/[\\/]/).pop() ?? "";
    const cleaned = baseName.replace(/[\x00-\x1f\x7f]/g, "").trim() || "cv.pdf";
    const chars = Array.from(cleaned);
    if (chars.length <= 150) return cleaned;

    const extension = /\.pdf$/i.test(cleaned) ? chars.slice(-4).join("") : "";
    const base = extension ? chars.slice(0, -4) : chars;
    return `${base.slice(0, 150 - Array.from(extension).length).join("")}${extension}`;
}

export async function saveCv(
    candidateUserId: string,
    file: Express.Multer.File
) {
    const activeCvCount = await countActiveCvsByCandidateUserId(candidateUserId);
    if (activeCvCount >= MAX_ACTIVE_CVS_PER_CANDIDATE) {
        throw new AppError(409, `CV limit reached (${MAX_ACTIVE_CVS_PER_CANDIDATE}). Delete a CV before uploading a new one.`);
    }

    const { filename, fullpath } = await resolvePath();

    try {
        await saveFile(fullpath, file.buffer);
        return await createCv({
            candidateUserId,
            filename: normalizeUploadFilename(file.originalname),
            storageKey: filename,
            sizeBytes: file.size,
            isDefault: false
        });
    } catch (error) {
        try {
            await unlink(fullpath);
        } catch (cleanupError) {
            if ((cleanupError as NodeJS.ErrnoException).code !== "ENOENT") {
                console.error("File cleanup failed:", cleanupError);
            }
        }
        throw error;
    }
}

export async function getCvs(candidateUserId: string) {
    const cvs = await findCvsByCandidateUserId(candidateUserId);
    return cvs.map(({ id, filename, sizeBytes, isDefault, createdAt }) => ({
        id,
        filename,
        sizeBytes,
        isDefault,
        mimeType: "application/pdf" as const,
        uploadedAt: createdAt.toISOString(),
    }));
}

export function getCvForDownload(candidateUserId: string, cvId: number) {
    return findCvByIdAndCandidateUserId(cvId, candidateUserId);
}

function isCvReferenceConstraintError(error: unknown) {
    return typeof error === "object" && error !== null && "code" in error
        && (error.code === "P2003" || error.code === "P2014");
}

export async function deleteCandidateCv(candidateUserId: string, cvId: number) {
    const cv = await findCvForDeletion(cvId, candidateUserId);
    if (!cv) throw new AppError(404, "CV not found");

    try {
        const result = await hardDeleteCandidateCv(cvId, candidateUserId);
        if (result.count === 0) throw new AppError(404, "CV not found");
    } catch (error) {
        if (error instanceof AppError || !isCvReferenceConstraintError(error)) throw error;
        const result = await softDeleteCandidateCv(cvId, candidateUserId);
        if (result.count === 0) throw new AppError(404, "CV not found");
        return;
    }

    try {
        await deleteCvFile(cv.storageKey);
    } catch (error) {
        console.error("CV file cleanup failed after row deletion", {
            cvId,
            storageKey: cv.storageKey,
            error: error instanceof Error ? error.message : "Unknown file error",
        });
    }
}
