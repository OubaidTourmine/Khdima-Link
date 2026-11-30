import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";

export async function resolvePath() {
    const filename = `${randomUUID()}.pdf`;
    const directory = path.resolve("uploads/cvs");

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