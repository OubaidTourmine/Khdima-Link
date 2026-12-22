import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, writeFile, unlink } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import path from "node:path";
import { AppError } from "./app-error.js";

const uploadsDirectory = "uploads";
const cvDirectory = "cvs";

export async function resolvePath() {
    const filename = `${randomUUID()}.pdf`;
    const directory = path.resolve(uploadsDirectory, cvDirectory);

    await mkdir(directory, { recursive: true });

    const fullpath = path.join(directory, filename);

    return { filename, fullpath };
}

export async function saveFile(
    fullpath: string,
    buffer: Buffer
) {
    await writeFile(fullpath, buffer, { flag: "wx" });
}

export async function deleteFile(fullpath: string) {
    await unlink(fullpath);
}

export async function deleteCvFile(storageKey: string) {
    if (storageKey.length !== 40 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$/.test(storageKey)) {
        throw new AppError(404, "CV not found");
    }
    if (process.platform !== "linux") throw new Error("CV file deletion is unsupported on this platform");

    const directoryFlags = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
    let uploads: FileHandle | undefined;
    let directory: FileHandle | undefined;
    try {
        uploads = await open(uploadsDirectory, directoryFlags);
        directory = await open(`/proc/self/fd/${uploads.fd}/${cvDirectory}`, directoryFlags);
        await unlink(`/proc/self/fd/${directory.fd}/${storageKey}`);
    } finally {
        await directory?.close().catch(() => {});
        await uploads?.close().catch(() => {});
    }
}

export async function openCvFile(
    storageKey: string,
    options: { logMissing?: boolean; missingMessage?: string } = {},
) {
    if (storageKey.length !== 40 || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.pdf$/.test(storageKey)) {
        throw new AppError(404, "CV not found");
    }
    if (process.platform !== "linux") {
        throw new AppError(500, "Could not read CV");
    }

    const directoryFlags = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
    const fileFlags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
    let uploads: FileHandle | undefined;
    let directory: FileHandle | undefined;
    let file: FileHandle | undefined;
    try {
        // Resolve each child from its open parent so directory swaps cannot redirect the read.
        uploads = await open(uploadsDirectory, directoryFlags);
        directory = await open(`/proc/self/fd/${uploads.fd}/${cvDirectory}`, directoryFlags);
        file = await open(`/proc/self/fd/${directory.fd}/${storageKey}`, fileFlags);
        const stat = await file.stat();
        if (!stat.isFile() || stat.nlink !== 1) throw new AppError(404, "CV not found");

        const header = Buffer.alloc(5);
        const { bytesRead } = await file.read(header, 0, header.length, 0);
        if (bytesRead !== header.length || !header.equals(Buffer.from("%PDF-"))) {
            throw new AppError(404, "CV not found");
        }

        return { stream: file.createReadStream({ start: 0, end: stat.size - 1 }), sizeBytes: stat.size };
    } catch (error) {
        await file?.close().catch(() => {});
        if (error instanceof AppError) throw error;
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT") {
            if (options.logMissing) console.error("CV file is missing from storage", { storageKey });
            throw new AppError(404, options.missingMessage ?? "CV not found");
        }
        if (code === "ELOOP" || code === "ENOTDIR") {
            throw new AppError(404, "CV not found");
        }
        throw new AppError(500, "Could not read CV");
    } finally {
        await directory?.close().catch(() => {});
        await uploads?.close().catch(() => {});
    }
}
